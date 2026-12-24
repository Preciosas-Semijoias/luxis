import { renderHook, act } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import {
  useMediaUpload,
  MAX_INPUT_BYTES,
  MAX_UPLOAD_BYTES,
  type UploadTarget
} from './use-media-upload'
import { BatchUploadError } from '@/lib/upload-error'

const resize = vi.fn()
vi.mock('@/lib/resize-image', () => ({
  resizeToJpeg: (...a: unknown[]) => resize(...a)
}))

const createUrl = vi.fn()
const createCampaignUrl = vi.fn()
vi.mock('@/api/product-models/product-models', () => ({
  createProductModelImageUploadUrl: (...a: unknown[]) => createUrl(...a)
}))
vi.mock('@/api/campaigns/campaigns', () => ({
  createCampaignImageUploadUrl: (...a: unknown[]) => createCampaignUrl(...a)
}))

const variant = (suffix: string) => ({
  url: 'https://bucket.s3.amazonaws.com',
  fields: { key: `product-models/a${suffix}.jpg`, policy: suffix || 'p' },
  key: `product-models/a${suffix}.jpg`,
  publicUrl: `https://cdn.example/product-models/a${suffix}.jpg`
})

const policy = {
  data: {
    ...variant(''),
    expiresAt: 1,
    medium: variant('-medium'),
    thumb: variant('-thumb')
  },
  status: 200
}

async function setup(target?: UploadTarget, locale = 'pt') {
  const messages = await loadMessages(locale)
  return renderHook(() => useMediaUpload(target), {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale={locale} messages={messages as never}>
        {children}
      </NextIntlClientProvider>
    )
  })
}

const UPLOAD_ERROR = async () =>
  ((await loadMessages('pt')) as any).HookFeedback.media.uploadError as string

const input = () => new File(['abc'], 'a.png', { type: 'image/png' })
const fetchMock = vi.fn()
const ok = { ok: true, status: 204 }
const refused = { ok: false, status: 403 }

beforeEach(() => {
  resize
    .mockReset()
    .mockImplementation(
      async (_file: Blob, maxSide: number) =>
        new File(['j'], `${maxSide}.jpg`, { type: 'image/jpeg' })
    )
  createUrl.mockReset().mockResolvedValue(policy)
  createCampaignUrl.mockReset().mockResolvedValue(policy)
  fetchMock.mockReset().mockResolvedValue(ok)
  vi.stubGlobal('fetch', fetchMock)
})

describe('useMediaUpload', () => {
  it('pede a política como image/jpeg e envia original, média e miniatura', async () => {
    const { result } = await setup()
    const file = input()
    let urls: string[] = []
    await act(async () => {
      urls = await result.current.upload([file])
    })
    expect(createUrl).toHaveBeenCalledWith({ contentType: 'image/jpeg' })
    expect(resize.mock.calls).toEqual([
      [file, 1600, 0.82],
      [file, 960, 0.8],
      [file, 480, 0.72]
    ])
    const forms = fetchMock.mock.calls.map((c) => c[1].body as FormData)
    expect(forms.map((f) => [...f.keys()])).toEqual([
      ['key', 'policy', 'file'],
      ['key', 'policy', 'file'],
      ['key', 'policy', 'file']
    ])
    expect(
      forms.map((f) => [f.get('key'), (f.get('file') as File).name])
    ).toEqual([
      ['product-models/a.jpg', '1600.jpg'],
      ['product-models/a-medium.jpg', '960.jpg'],
      ['product-models/a-thumb.jpg', '480.jpg']
    ])
    expect(urls).toEqual(['https://cdn.example/product-models/a.jpg'])
    expect(result.current.uploading).toBe(false)
  })

  it('campanha reduz o original para 2400', async () => {
    const { result } = await setup('campaign')
    const file = input()
    await act(async () => {
      await result.current.upload([file])
    })
    expect(createCampaignUrl).toHaveBeenCalledWith({
      contentType: 'image/jpeg'
    })
    expect(createUrl).not.toHaveBeenCalled()
    expect(resize.mock.calls.map((c) => c[1])).toEqual([2400, 960, 480])
  })

  it.each([
    ['no original', [refused]],
    ['na média', [ok, refused]],
    ['na miniatura', [ok, ok, refused]]
  ])('falha %s não devolve URL', async (_where, responses) => {
    for (const response of responses) fetchMock.mockResolvedValueOnce(response)
    const { result } = await setup()
    const message = await UPLOAD_ERROR()
    await act(async () => {
      await expect(result.current.upload([input()])).rejects.toThrow(message)
    })
    expect(fetchMock).toHaveBeenCalledTimes(responses.length)
    expect(result.current.uploading).toBe(false)
  })

  it('imagem que não dá para reduzir falha com mensagem, sem tocar na rede', async () => {
    resize.mockRejectedValueOnce(new Error('canvas'))
    const { result } = await setup()
    const message = await UPLOAD_ERROR()
    await act(async () => {
      await expect(result.current.upload([input()])).rejects.toThrow(message)
    })
    expect(createUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  const jpegOf = (bytes: number) =>
    new File([new Uint8Array(bytes)], 'a.jpg', { type: 'image/jpeg' })

  it('aceita entrada de 15 MB e envia os três reduzidos', async () => {
    const { result } = await setup()
    let urls: string[] = []
    await act(async () => {
      urls = await result.current.upload([jpegOf(15 * 1024 * 1024)])
    })
    expect(urls).toEqual(['https://cdn.example/product-models/a.jpg'])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('recusa tipo fora da lista e entrada acima de 50 MB sem tocar na rede', async () => {
    const { result } = await setup()
    const big = jpegOf(MAX_INPUT_BYTES + 1)
    const gif = new File(['x'], 'c.gif', { type: 'image/gif' })
    await act(async () => {
      await expect(result.current.upload([big])).rejects.toThrow('50 MB')
      await expect(result.current.upload([gif])).rejects.toThrow()
    })
    expect(MAX_INPUT_BYTES).toBe(50 * 1024 * 1024)
    expect(resize).not.toHaveBeenCalled()
    expect(createUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('recusa original reduzido acima de 10 MB sem tocar na rede', async () => {
    resize.mockResolvedValueOnce(jpegOf(MAX_UPLOAD_BYTES + 1))
    const { result } = await setup()
    await act(async () => {
      await expect(result.current.upload([input()])).rejects.toThrow('10 MB')
    })
    expect(createUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    [
      'pt',
      'Fotos não enviadas: b.gif (Use uma imagem JPEG, PNG ou WebP); c.png (Erro ao enviar a imagem)'
    ],
    [
      'en',
      'Photos not uploaded: b.gif (Use a JPEG, PNG or WebP image); c.png (Error uploading the image)'
    ]
  ])(
    'lote com falha no meio devolve as que subiram e nomeia as outras (%s)',
    async (locale, message) => {
      // a sobe (3 POSTs), b é recusada antes da rede, c falha na média, d sobe
      for (const response of [ok, ok, ok, ok, refused, ok, ok, ok]) {
        fetchMock.mockResolvedValueOnce(response)
      }
      const png = (name: string) =>
        new File(['abc'], name, { type: 'image/png' })
      const files = [
        png('a.png'),
        new File(['x'], 'b.gif', { type: 'image/gif' }),
        png('c.png'),
        png('d.png')
      ]
      const { result } = await setup(undefined, locale)
      let failure: unknown
      await act(async () => {
        failure = await result.current.upload(files).catch((e) => e)
      })
      expect(failure).toBeInstanceOf(BatchUploadError)
      expect((failure as BatchUploadError).message).toBe(message)
      expect((failure as BatchUploadError).urls).toEqual([
        'https://cdn.example/product-models/a.jpg',
        'https://cdn.example/product-models/a.jpg'
      ])
      expect(fetchMock).toHaveBeenCalledTimes(8)
      expect(result.current.uploading).toBe(false)
    }
  )
})
