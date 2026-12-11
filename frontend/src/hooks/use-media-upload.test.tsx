import { renderHook, act } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { useMediaUpload, MAX_UPLOAD_BYTES } from './use-media-upload'

const compress = vi.fn()
vi.mock('browser-image-compression', () => ({
  default: (...a: unknown[]) => compress(...a)
}))

const createUrl = vi.fn()
vi.mock('@/api/product-models/product-models', () => ({
  createProductModelImageUploadUrl: (...a: unknown[]) => createUrl(...a)
}))

const policy = {
  data: {
    url: 'https://bucket.s3.amazonaws.com',
    fields: { key: 'product-models/a.jpg', policy: 'p' },
    key: 'product-models/a.jpg',
    publicUrl: 'https://cdn.example/product-models/a.jpg',
    expiresAt: 1,
    thumb: {
      url: 'https://bucket.s3.amazonaws.com',
      fields: { key: 'product-models/a-thumb.webp', policy: 't' },
      key: 'product-models/a-thumb.webp',
      publicUrl: 'https://cdn.example/product-models/a-thumb.webp'
    }
  },
  status: 200
}

async function setup() {
  const messages = await loadMessages('pt')
  return renderHook(() => useMediaUpload(), {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="pt" messages={messages as never}>
        {children}
      </NextIntlClientProvider>
    )
  })
}

const fetchMock = vi.fn()
beforeEach(() => {
  compress
    .mockReset()
    .mockResolvedValue(new File(['t'], 't.webp', { type: 'image/webp' }))
  createUrl.mockReset().mockResolvedValue(policy)
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 204 })
  vi.stubGlobal('fetch', fetchMock)
})

describe('useMediaUpload', () => {
  it('pede a política com o content-type, envia o FormData (file por último) e devolve publicUrl', async () => {
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    let urls: string[] = []
    await act(async () => {
      urls = await result.current.upload([file])
    })
    expect(createUrl).toHaveBeenCalledWith({ contentType: 'image/jpeg' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://bucket.s3.amazonaws.com')
    const keys = [...(init.body as FormData).keys()]
    expect(keys).toEqual(['key', 'policy', 'file'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(urls).toEqual(['https://cdn.example/product-models/a.jpg'])
    expect(result.current.uploading).toBe(false)
  })

  it('recusa arquivo grande demais e tipo fora da lista sem tocar na rede', async () => {
    const { result } = await setup()
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'b.jpg', {
      type: 'image/jpeg'
    })
    const gif = new File(['x'], 'c.gif', { type: 'image/gif' })
    await act(async () => {
      await expect(result.current.upload([big])).rejects.toThrow()
      await expect(result.current.upload([gif])).rejects.toThrow()
    })
    expect(createUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('falha quando o S3 recusa o envio', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403 })
    const { result } = await setup()
    const file = new File(['abc'], 'a.png', { type: 'image/png' })
    await act(async () => {
      await expect(result.current.upload([file])).rejects.toThrow()
    })
    expect(result.current.uploading).toBe(false)
  })

  it('gera a miniatura webp (~480 px) e a envia pela política thumb', async () => {
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    await act(async () => {
      await result.current.upload([file])
    })
    expect(compress).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        maxWidthOrHeight: 480,
        fileType: 'image/webp'
      })
    )
    const thumbCall = fetchMock.mock.calls[1]
    const form = thumbCall[1].body as FormData
    expect([...form.keys()]).toEqual(['key', 'policy', 'file'])
    expect(form.get('key')).toBe('product-models/a-thumb.webp')
    expect((form.get('file') as File).type).toBe('image/webp')
  })

  it('falha ao gerar a miniatura não bloqueia: original sobe e devolve a URL', async () => {
    compress.mockRejectedValue(new Error('canvas'))
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    let urls: string[] = []
    await act(async () => {
      urls = await result.current.upload([file])
    })
    expect(urls).toEqual(['https://cdn.example/product-models/a.jpg'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falha ao enviar a miniatura não bloqueia', async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 204 })
      .mockResolvedValueOnce({ ok: false, status: 403 })
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    let urls: string[] = []
    await act(async () => {
      urls = await result.current.upload([file])
    })
    expect(urls).toEqual(['https://cdn.example/product-models/a.jpg'])
  })

  it('miniatura que não saiu webp ou passou de 512 KB não é enviada', async () => {
    compress.mockResolvedValue(new File(['t'], 't.jpg', { type: 'image/jpeg' }))
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    await act(async () => {
      await result.current.upload([file])
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('se o original falhar, falha mesmo com a miniatura pronta', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403 })
    const { result } = await setup()
    const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    await act(async () => {
      await expect(result.current.upload([file])).rejects.toThrow()
    })
  })
})
