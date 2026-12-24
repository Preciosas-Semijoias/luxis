import { BadRequestException } from '@nestjs/common'
import { S3Client } from '@aws-sdk/client-s3'
import { MediaService, thumbUrlFor } from '@/shared/infra/media/media.service'

const BASE = 'https://cdn.example.test'
const UUID = '123e4567-e89b-42d3-a456-426614174000'

const build = (overrides: Record<string, string | undefined> = {}) => {
  const values: Record<string, string | undefined> = {
    bucket: 'preciosas-media-test',
    region: 'us-east-2',
    base: BASE,
    endpoint: undefined,
    ...overrides
  }
  const config = {
    getMediaBucket: () => values.bucket,
    getMediaRegion: () => values.region,
    getMediaPublicBaseUrl: () => values.base,
    getMediaEndpoint: () => values.endpoint
  }
  const send = jest.fn().mockResolvedValue({})
  const client = new S3Client({
    region: 'us-east-2',
    credentials: {
      accessKeyId: 'AKIATESTTESTTEST',
      secretAccessKey: 'segredo-de-teste'
    }
  })
  client.send = send as never
  return { service: new MediaService(config as never, client), send }
}

const decodePolicy = (fields: Record<string, string>) =>
  JSON.parse(Buffer.from(fields.Policy, 'base64').toString('utf8')) as {
    expiration: string
    conditions: unknown[]
  }

describe('MediaService.createUploadPolicy', () => {
  it.each([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp']
  ] as const)(
    'aceita %s e gera chave product-models/<uuid>.%s',
    async (type, ext) => {
      const { service } = build()
      const out = await service.createUploadPolicy(type)
      expect(out.key).toMatch(
        new RegExp(`^product-models/[0-9a-f-]{36}\\.${ext}$`)
      )
      expect(out.fields.key).toBe(out.key)
      expect(out.fields['Content-Type']).toBe(type)
      expect(out.publicUrl).toBe(`${BASE}/${out.key}`)
      expect(out.url).toContain('preciosas-media-test')
    }
  )

  it('a política limita content-type, tamanho (10 MB) e validade (300 s)', async () => {
    const { service } = build()
    const before = Math.floor(Date.now() / 1000)
    const out = await service.createUploadPolicy('image/png')
    const policy = decodePolicy(out.fields)
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        { bucket: 'preciosas-media-test' },
        ['content-length-range', 1, 10 * 1024 * 1024],
        { 'Content-Type': 'image/png' }
      ])
    )
    expect(policy.conditions).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: out.key })])
    )
    expect(out.expiresAt).toBeGreaterThanOrEqual(before + 299)
    expect(out.expiresAt).toBeLessThanOrEqual(before + 302)
    const exp = Math.floor(new Date(policy.expiration).getTime() / 1000)
    expect(exp).toBeLessThanOrEqual(before + 302)
  })

  it('assina original, média e miniatura com o mesmo uuid e cache imutável', async () => {
    const { service } = build()
    const p = await service.createUploadPolicy('image/jpeg')
    const id = p.key.replace('product-models/', '').replace('.jpg', '')
    expect(p.medium.key).toBe(`product-models/${id}-medium.jpg`)
    expect(p.thumb.key).toBe(`product-models/${id}-thumb.jpg`)
    for (const part of [p, p.medium, p.thumb]) {
      expect(part.fields['Cache-Control']).toBe(
        'public, max-age=31536000, immutable'
      )
      expect(decodePolicy(part.fields).conditions).toEqual(
        expect.arrayContaining([
          { 'Cache-Control': 'public, max-age=31536000, immutable' }
        ])
      )
    }
    expect(p.medium.fields['Content-Type']).toBe('image/jpeg')
  })

  it.each([
    ['medium', 1536 * 1024],
    ['thumb', 512 * 1024]
  ] as const)(
    'a política da variante %s limita jpeg, tamanho (%d bytes) e validade (300 s)',
    async (variant, maxBytes) => {
      const { service } = build()
      const before = Math.floor(Date.now() / 1000)
      const out = await service.createUploadPolicy('image/png')
      const part = out[variant]
      expect(part.publicUrl).toBe(`${BASE}/${part.key}`)
      expect(part.fields.key).toBe(part.key)
      expect(part.fields['Content-Type']).toBe('image/jpeg')
      expect(part.url).toContain('preciosas-media-test')
      const policy = decodePolicy(part.fields)
      expect(policy.conditions).toEqual(
        expect.arrayContaining([
          { bucket: 'preciosas-media-test' },
          ['content-length-range', 1, maxBytes],
          { 'Content-Type': 'image/jpeg' },
          expect.objectContaining({ key: part.key })
        ])
      )
      const exp = Math.floor(new Date(policy.expiration).getTime() / 1000)
      expect(exp).toBeLessThanOrEqual(before + 302)
      expect(exp).toBeGreaterThanOrEqual(before + 299)
      expect(JSON.stringify(part)).not.toContain('segredo-de-teste')
    }
  )

  it('nunca devolve a chave secreta', async () => {
    const { service } = build()
    const out = await service.createUploadPolicy('image/jpeg')
    const serialized = JSON.stringify(out)
    expect(serialized).not.toContain('segredo-de-teste')
    expect(Object.keys(out.fields).join(',')).not.toMatch(/secret/i)
  })

  it.each([
    'image/gif',
    'image/svg+xml',
    'text/html',
    'application/pdf',
    '',
    'toString',
    '__proto__',
    'constructor'
  ])('recusa %p com 400', async (type) => {
    const { service } = build()
    await expect(
      service.createUploadPolicy(type as never)
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('sem bucket configurado falha com erro claro', async () => {
    const { service } = build({ bucket: undefined })
    await expect(service.createUploadPolicy('image/png')).rejects.toThrow(
      /MEDIA_BUCKET/
    )
  })
})

describe('MediaService.deleteByPublicUrl', () => {
  it('chama DeleteObject com a chave certa', async () => {
    const { service, send } = build()
    await service.deleteByPublicUrl(`${BASE}/product-models/abc.jpg`)
    expect(send).toHaveBeenCalledTimes(1)
    const cmd = send.mock.calls[0][0]
    expect(cmd.constructor.name).toBe('DeleteObjectCommand')
    expect(cmd.input).toEqual({
      Bucket: 'preciosas-media-test',
      Key: 'product-models/abc.jpg'
    })
  })

  it('apaga também a média e a miniatura derivadas', async () => {
    const { service, send } = build()
    await service.deleteByPublicUrl(`${BASE}/product-models/${UUID}.png`)
    const keys = send.mock.calls.map((c) => c[0].input.Key)
    expect(keys).toEqual([
      `product-models/${UUID}.png`,
      `product-models/${UUID}-medium.jpg`,
      `product-models/${UUID}-thumb.jpg`
    ])
  })

  it('erro ao apagar o original não impede apagar as variantes (só log)', async () => {
    const { service, send } = build()
    send.mockRejectedValueOnce(new Error('S3 fora'))
    await service.deleteByPublicUrl(`${BASE}/product-models/${UUID}.jpg`)
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('URL legada (fora do padrão uuid) não gera apagamento de variante', async () => {
    const { service, send } = build()
    await service.deleteByPublicUrl(`${BASE}/product-models/abc.jpg`)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it.each([
    'https://legado.example.test/image/upload/m.jpg',
    'https://cdn.example.test.evil.com/product-models/a.jpg',
    'https://outro.example.test/product-models/a.jpg',
    'http://cdn.example.test/product-models/a.jpg',
    `${BASE}/outra-pasta/a.jpg`,
    `${BASE}/product-models/../segredo.jpg`,
    'não é url',
    ''
  ])('ignora %p sem chamar o S3', async (url) => {
    const { service, send } = build()
    await service.deleteByPublicUrl(url)
    expect(send).not.toHaveBeenCalled()
  })

  it('não derruba a operação se o S3 falhar', async () => {
    const { service, send } = build()
    send.mockRejectedValue(new Error('S3 fora'))
    await expect(
      service.deleteByPublicUrl(`${BASE}/product-models/abc.jpg`)
    ).resolves.toBeUndefined()
  })

  it('sem configuração de mídia não chama o S3', async () => {
    const { service, send } = build({ base: undefined })
    await service.deleteByPublicUrl(`${BASE}/product-models/abc.jpg`)
    expect(send).not.toHaveBeenCalled()
  })
})

describe('thumbUrlFor', () => {
  it('converte <uuid>.<ext> em <uuid>-thumb.jpg', () => {
    for (const ext of ['jpg', 'png', 'webp']) {
      expect(thumbUrlFor(`${BASE}/product-models/${UUID}.${ext}`)).toBe(
        `${BASE}/product-models/${UUID}-thumb.jpg`
      )
    }
  })
  it('URL fora da convenção volta intacta', () => {
    expect(thumbUrlFor('https://x/legado.jpg')).toBe('https://x/legado.jpg')
    for (const variant of ['medium', 'thumb']) {
      const url = `${BASE}/product-models/${UUID}-${variant}.jpg`
      expect(thumbUrlFor(url)).toBe(url)
    }
  })
})

describe('MediaService.assertOwnUrl', () => {
  it.each([
    `${BASE}/product-models/${UUID}-medium.jpg`,
    `${BASE}/product-models/${UUID}-thumb.jpg`
  ])('a variante nunca é aceita como URL de entrada: %p', (url) => {
    const { service } = build()
    expect(() => service.assertOwnUrl(url)).toThrow(BadRequestException)
  })

  it('aceita URL do base URL e recusa as de fora com 400', () => {
    const { service } = build()
    expect(() =>
      service.assertOwnUrl(`${BASE}/product-models/${UUID}.jpg`)
    ).not.toThrow()
    expect(() =>
      service.assertOwnUrl('https://legado.example.test/x/a.jpg')
    ).toThrow(BadRequestException)
    expect(() =>
      service.assertOwnUrl('https://cdn.example.test.evil.com/a.jpg')
    ).toThrow(BadRequestException)
  })

  it.each([
    `${BASE}/outra-pasta/${UUID}.jpg`,
    `${BASE}/product-models/a.jpg`,
    `${BASE}/product-models/${UUID}.gif`,
    `${BASE}/product-models/sub/${UUID}.jpg`,
    `${BASE}/product-models/${UUID}.jpg.html`,
    `${BASE}/product-models/../${UUID}.jpg`
  ])('recusa %p (fora de product-models/<uuid>.ext)', (url) => {
    const { service } = build()
    expect(() => service.assertOwnUrl(url)).toThrow(BadRequestException)
  })

  it('sem base URL configurada recusa tudo', () => {
    const { service } = build({ base: undefined })
    expect(() =>
      service.assertOwnUrl(`${BASE}/product-models/${UUID}.jpg`)
    ).toThrow(BadRequestException)
  })
})

describe('MediaService: endpoints em dev (Docker)', () => {
  const make = (internal: string | undefined) => {
    const config = {
      getMediaBucket: () => 'preciosas-media-dev',
      getMediaRegion: () => 'us-east-2',
      getMediaPublicBaseUrl: () => 'http://localhost:4010/media/files',
      getMediaEndpoint: () => 'http://localhost:4010/media',
      getMediaInternalEndpoint: () => internal ?? 'http://localhost:4010/media'
    }
    return new MediaService(config as never)
  }
  const endpointOf = async (client: S3Client) =>
    (await client.config.endpoint?.())?.hostname

  it('a exclusão usa o endpoint interno; o POST pré-assinado, o do navegador', async () => {
    const service = make('http://mocks:4010/media') as unknown as {
      getClient(): S3Client
      getServerClient(): S3Client
    }
    expect(await endpointOf(service.getServerClient())).toBe('mocks')
    expect(await endpointOf(service.getClient())).toBe('localhost')
  })

  it('sem endpoint interno a exclusão cai no endpoint comum', async () => {
    const service = make(undefined) as unknown as {
      getServerClient(): S3Client
    }
    expect(await endpointOf(service.getServerClient())).toBe('localhost')
  })
})

describe('MediaService: pasta de campanhas', () => {
  it('createUploadPolicy(tipo, "campaigns") gera campaigns/<uuid>.<ext> e as variantes na mesma pasta', async () => {
    const { service } = build()
    const out = await service.createUploadPolicy('image/webp', 'campaigns')
    expect(out.key).toMatch(/^campaigns\/[0-9a-f-]{36}\.webp$/)
    expect(out.publicUrl).toBe(`${BASE}/${out.key}`)
    expect(out.medium.key).toBe(out.key.replace(/\.webp$/, '-medium.jpg'))
    expect(out.thumb.key).toBe(out.key.replace(/\.webp$/, '-thumb.jpg'))
    expect(out.fields.key).toBe(out.key)
  })

  it('a política de campanha mantém limites (10 MB, 300 s)', async () => {
    const { service } = build()
    const out = await service.createUploadPolicy('image/png', 'campaigns')
    expect(decodePolicy(out.fields).conditions).toEqual(
      expect.arrayContaining([['content-length-range', 1, 10 * 1024 * 1024]])
    )
  })

  it('o padrão continua product-models', async () => {
    const { service } = build()
    expect((await service.createUploadPolicy('image/png')).key).toMatch(
      /^product-models\//
    )
  })

  it('assertOwnUrl(url, "campaigns") aceita campaigns/ e recusa product-models/', () => {
    const { service } = build()
    expect(() =>
      service.assertOwnUrl(`${BASE}/campaigns/${UUID}.jpg`, 'campaigns')
    ).not.toThrow()
    expect(() =>
      service.assertOwnUrl(`${BASE}/product-models/${UUID}.jpg`, 'campaigns')
    ).toThrow(BadRequestException)
    expect(() =>
      service.assertOwnUrl(`${BASE}/campaigns/${UUID}-thumb.jpg`, 'campaigns')
    ).toThrow(BadRequestException)
  })

  it('foto de peça (padrão) recusa campaigns/', () => {
    const { service } = build()
    expect(() => service.assertOwnUrl(`${BASE}/campaigns/${UUID}.jpg`)).toThrow(
      BadRequestException
    )
  })

  it('deleteByPublicUrl apaga os três objetos de campaigns/', async () => {
    const { service, send } = build()
    await service.deleteByPublicUrl(`${BASE}/campaigns/${UUID}.jpg`)
    const keys = send.mock.calls.map((c) => c[0].input.Key)
    expect(keys).toEqual([
      `campaigns/${UUID}.jpg`,
      `campaigns/${UUID}-medium.jpg`,
      `campaigns/${UUID}-thumb.jpg`
    ])
  })

  it('thumbUrlFor converte também campaigns/<uuid>.<ext>', () => {
    expect(thumbUrlFor(`${BASE}/campaigns/${UUID}.jpg`)).toBe(
      `${BASE}/campaigns/${UUID}-thumb.jpg`
    )
  })
})
