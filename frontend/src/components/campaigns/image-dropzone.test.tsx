import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { ImageDropzone } from './image-dropzone'

const createCampaignUrl = vi.fn()
const createModelUrl = vi.fn()
vi.mock('@/api/campaigns/campaigns', () => ({
  createCampaignImageUploadUrl: (...a: unknown[]) => createCampaignUrl(...a)
}))
vi.mock('@/api/product-models/product-models', () => ({
  createProductModelImageUploadUrl: (...a: unknown[]) => createModelUrl(...a)
}))
vi.mock('@/lib/resize-image', () => ({
  resizeToJpeg: async () => new File(['j'], 'photo.jpg', { type: 'image/jpeg' })
}))
const readSize = vi.fn()
vi.mock('@/lib/photo', async (orig) => ({
  ...(await orig<typeof import('@/lib/photo')>()),
  readImageSize: (...a: unknown[]) => readSize(...a)
}))

const messages = await loadMessages('pt')
const PUBLIC =
  'https://cdn.example/campaigns/3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b.webp'
const fetchMock = vi.fn()

beforeEach(() => {
  createCampaignUrl.mockReset().mockResolvedValue({
    status: 200,
    data: {
      url: 'https://bucket.s3.amazonaws.com',
      fields: { key: 'campaigns/a.webp' },
      key: 'campaigns/a.webp',
      publicUrl: PUBLIC,
      expiresAt: 1,
      medium: { url: 'https://bucket.s3.amazonaws.com', fields: {} },
      thumb: { url: 'https://bucket.s3.amazonaws.com', fields: {} }
    }
  })
  createModelUrl.mockReset()
  readSize.mockReset().mockResolvedValue({ width: 2400, height: 800 })
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 204 })
  vi.stubGlobal('fetch', fetchMock)
})

function setup(
  props: Partial<React.ComponentProps<typeof ImageDropzone>> = {}
) {
  const onChange = vi.fn()
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <ImageDropzone
        value={null}
        onChange={onChange}
        label="Imagem desktop"
        recommendedSize={{ width: 2400, height: 800 }}
        {...props}
      />
    </NextIntlClientProvider>
  )
  return { onChange }
}

const file = (type = 'image/webp', size = 10) =>
  new File([new Uint8Array(size)], 'a.webp', { type })

describe('ImageDropzone', () => {
  it('soltar um arquivo envia pela política de campanha e devolve a URL pública', async () => {
    const { onChange } = setup()
    await act(async () => {
      fireEvent.drop(screen.getByTestId('dropzone'), {
        dataTransfer: { files: [file()] }
      })
    })
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        url: PUBLIC,
        focusX: 50,
        focusY: 50
      })
    )
    expect(createCampaignUrl).toHaveBeenCalledWith({
      contentType: 'image/jpeg'
    })
    expect(createModelUrl).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalled()
  })

  it('clicar abre o seletor e o arquivo escolhido também envia', async () => {
    const { onChange } = setup()
    const input = screen.getByLabelText('Imagem desktop') as HTMLInputElement
    const click = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: /arraste|clique/i }))
    expect(click).toHaveBeenCalled()
    await act(async () => {
      fireEvent.change(input, { target: { files: [file()] } })
    })
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  it('tipo fora da política: erro e nenhuma chamada de rede', async () => {
    const { onChange } = setup()
    await act(async () => {
      fireEvent.drop(screen.getByTestId('dropzone'), {
        dataTransfer: { files: [file('image/gif')] }
      })
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /JPEG, PNG ou WebP/
    )
    expect(createCampaignUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('arquivo acima de 50 MB: erro e nenhuma chamada de rede', async () => {
    setup()
    await act(async () => {
      fireEvent.drop(screen.getByTestId('dropzone'), {
        dataTransfer: { files: [file('image/webp', 50 * 1024 * 1024 + 1)] }
      })
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(/50 MB/)
    expect(createCampaignUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('abaixo do tamanho recomendado avisa mas aceita', async () => {
    readSize.mockResolvedValue({ width: 800, height: 300 })
    const { onChange } = setup()
    await act(async () => {
      fireEvent.drop(screen.getByTestId('dropzone'), {
        dataTransfer: { files: [file()] }
      })
    })
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(await screen.findByRole('status')).toHaveTextContent(/2400/)
  })

  it('a prévia usa a miniatura da campanha e cai no original se faltar', () => {
    setup({ value: { url: PUBLIC, focusX: 20, focusY: 80 } })
    const img = screen.getByAltText('Imagem desktop') as HTMLImageElement
    expect(img.getAttribute('src')).toBe(PUBLIC.replace('.webp', '-thumb.jpg'))
    fireEvent.error(img)
    expect(img.getAttribute('src')).toBe(PUBLIC)
  })

  it('com imagem mostra substituir, foco e remover; remover devolve null', () => {
    const { onChange } = setup({
      value: { url: PUBLIC, focusX: 20, focusY: 80 }
    })
    expect(
      screen.getByRole('button', { name: /Substituir/ })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /foco/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Remover/ }))
    expect(onChange).toHaveBeenCalledWith(null)
  })
})
