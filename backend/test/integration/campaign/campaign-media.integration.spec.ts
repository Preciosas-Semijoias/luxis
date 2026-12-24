import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { BadRequestException } from '@nestjs/common'
import { S3Client } from '@aws-sdk/client-s3'
import { DataSource } from 'typeorm'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { UpdateCampaignUseCase } from '@/modules/campaign/application/use-cases/update-campaign.use-case'
import { HeaderMode } from '@/modules/campaign/domain/campaign.types'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { MediaService } from '@/shared/infra/media/media.service'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Imagens de campanha: só a chave campaigns/<uuid>.<ext> do nosso bucket; troca
 * apaga a antiga (e as variantes) se ninguém mais a usa; erro do S3 não derruba.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 campaign-media
 */
const d = pgEnabled ? describe : describe.skip

const BASE = 'https://cdn.example.test'
const img = (folder = 'campaigns', ext = 'jpg') =>
  `${BASE}/${folder}/${randomUUID()}.${ext}`

d('Campanha: mídia (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let create: CreateCampaignUseCase
  let update: UpdateCampaignUseCase
  let send: jest.Mock
  const userId = randomUUID() as UUID
  const user = { id: userId } as never
  const NOW = new Date('2026-12-07T12:00:00Z')
  const DAY = 86_400_000
  const day = (n: number) => new Date(NOW.getTime() + n * DAY)
  const deleted = () => send.mock.calls.map((c) => c[0].input.Key as string)
  const keyOf = (url: string) => url.slice(BASE.length + 1)

  const body = (over: Record<string, unknown> = {}) =>
    ({
      name: 'Natal',
      startsAt: day(1),
      endsAt: day(10),
      palette: 'vinho',
      headerMode: HeaderMode.BANNER,
      desktopImageUrl: img(),
      mobileImageUrl: img(),
      ...over
    }) as never

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM campaigns`)
    send = jest.fn().mockResolvedValue({})
    const client = new S3Client({
      region: 'us-east-2',
      credentials: { accessKeyId: 'AKIATESTTESTTEST', secretAccessKey: 's' }
    })
    client.send = send as never
    const config = {
      getMediaBucket: () => 'preciosas-media-test',
      getMediaRegion: () => 'us-east-2',
      getMediaPublicBaseUrl: () => BASE,
      getMediaEndpoint: () => undefined
    }
    const media = new MediaService(config as never, client)
    const repo = new CampaignTypeOrmRepository(ds)
    create = new CreateCampaignUseCase(repo, media)
    update = new UpdateCampaignUseCase(repo, media)
  })

  it('aceita chave campaigns/<uuid>.<ext> em todos os campos de imagem', async () => {
    const c = await create.execute(
      user,
      body({
        homeDesktopImageUrl: img('campaigns', 'png'),
        homeMobileImageUrl: img('campaigns', 'webp')
      }),
      NOW
    )
    expect(c.homeDesktopImageUrl).toMatch(/\.png$/)
  })

  it.each([
    ['foto de peça (product-models/)', img('product-models')],
    ['URL externa', 'https://evil.example.com/campaigns/a.jpg'],
    ['miniatura', `${BASE}/campaigns/${randomUUID()}-thumb.jpg`],
    ['média', `${BASE}/campaigns/${randomUUID()}-medium.jpg`],
    ['pasta errada', `${BASE}/outra/${randomUUID()}.jpg`]
  ])('recusa %s em qualquer campo de imagem (400)', async (_n, url) => {
    for (const field of [
      'desktopImageUrl',
      'mobileImageUrl',
      'homeDesktopImageUrl',
      'homeMobileImageUrl'
    ]) {
      await expect(
        create.execute(user, body({ [field]: url }), NOW)
      ).rejects.toBeInstanceOf(BadRequestException)
    }
    expect((await ds.query(`SELECT 1 FROM campaigns`)).length).toBe(0)
  })

  it('update: a URL idêntica à já salva é aceita (legada), e uma nova fora da chave é recusada', async () => {
    const c = await create.execute(user, body(), NOW)
    await expect(
      update.execute(
        c.id as UUID,
        { title: 'x', desktopImageUrl: c.desktopImageUrl } as never,
        NOW
      )
    ).resolves.toBeDefined()
    await expect(
      update.execute(
        c.id as UUID,
        { desktopImageUrl: img('product-models') } as never,
        NOW
      )
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('trocar a imagem apaga a antiga, a média e a miniatura', async () => {
    const c = await create.execute(user, body(), NOW)
    const old = c.desktopImageUrl as string
    await update.execute(c.id as UUID, { desktopImageUrl: img() } as never, NOW)
    expect(deleted()).toEqual([
      keyOf(old),
      keyOf(old).replace(/\.jpg$/, '-medium.jpg'),
      keyOf(old).replace(/\.jpg$/, '-thumb.jpg')
    ])
  })

  it('remover a imagem do bloco da home (null) também apaga', async () => {
    const home = img()
    const c = await create.execute(
      user,
      body({ homeDesktopImageUrl: home }),
      NOW
    )
    await update.execute(
      c.id as UUID,
      { homeDesktopImageUrl: null } as never,
      NOW
    )
    expect(deleted()).toContain(keyOf(home))
  })

  it('não apaga se outra campanha ainda usa a mesma URL', async () => {
    const shared = img()
    const a = await create.execute(user, body({ desktopImageUrl: shared }), NOW)
    await create.execute(
      user,
      body({
        name: 'B',
        startsAt: day(20),
        endsAt: day(30),
        desktopImageUrl: shared
      }),
      NOW
    )
    await update.execute(a.id as UUID, { desktopImageUrl: img() } as never, NOW)
    expect(deleted()).toEqual([])
  })

  it('não apaga se a mesma campanha passou a usar a URL em outro campo', async () => {
    const x = img()
    const c = await create.execute(user, body({ desktopImageUrl: x }), NOW)
    await update.execute(
      c.id as UUID,
      { desktopImageUrl: img(), homeDesktopImageUrl: x } as never,
      NOW
    )
    expect(deleted()).toEqual([])
  })

  it('arquivar não apaga imagens', async () => {
    const c = await create.execute(user, body(), NOW)
    await ds.query(`UPDATE campaigns SET archived_at = now() WHERE id = $1`, [
      c.id
    ])
    expect(deleted()).toEqual([])
  })

  it('erro do S3 ao apagar não derruba a edição', async () => {
    send.mockRejectedValue(new Error('S3 fora'))
    const c = await create.execute(user, body(), NOW)
    await expect(
      update.execute(c.id as UUID, { desktopImageUrl: img() } as never, NOW)
    ).resolves.toBeDefined()
  })

  it('editar sem trocar imagens não apaga nada', async () => {
    const c = await create.execute(user, body(), NOW)
    await update.execute(c.id as UUID, { title: 'Novo' } as never, NOW)
    expect(deleted()).toEqual([])
  })
})
