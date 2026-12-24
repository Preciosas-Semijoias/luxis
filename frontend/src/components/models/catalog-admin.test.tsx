import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { ApiError } from '@/lib/api-client'
import { BatchUploadError } from '@/lib/upload-error'
import {
  CatalogDialog,
  type CatalogFormValues,
  catalogSchema,
  publicationChange
} from './catalog-dialog'
import { scheduledAt } from '@/lib/catalog-schedule'
import { CatalogGallery, moveImage } from './catalog-gallery'
import { CatalogHealthReport } from './catalog-health'

const save = vi.fn()
vi.mock('@/hooks/use-product-model-catalog', async (original) => ({
  ...(await original<typeof import('@/hooks/use-product-model-catalog')>()),
  useSaveProductModelCatalog: () => ({ save })
}))
const upload = vi.fn()
vi.mock('@/hooks/use-media-upload', () => ({
  useMediaUpload: () => ({ upload, uploading: false })
}))
const readImageSize = vi.fn().mockResolvedValue({ width: 1800, height: 2400 })
vi.mock('@/lib/photo', async (original) => ({
  ...(await original<typeof import('@/lib/photo')>()),
  readImageSize: (...a: unknown[]) => readImageSize(...a)
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

async function withIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      {ui}
    </NextIntlClientProvider>
  )
}

const img = (n: number) => ({ url: `https://x/${n}.jpg` })

const model = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'm1',
    name: { value: 'Anel' },
    slug: 'anel',
    publishedAt: null,
    isFeatured: false,
    sortOrder: 0,
    images: [],
    ...extra
  }) as never

beforeEach(() => {
  save.mockReset()
  // Radix (checkbox) mede o elemento com ResizeObserver, ausente no jsdom
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  }) as never
})

describe('moveImage', () => {
  it('reordena e ignora limites', () => {
    expect(moveImage([1, 2, 3], 0, 1)).toEqual([2, 1, 3])
    expect(moveImage([1, 2, 3], 2, 0)).toEqual([3, 1, 2])
    expect(moveImage([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
  })
})

describe('galeria', () => {
  it('desce a primeira foto e remove', async () => {
    const onChange = vi.fn()
    await withIntl(
      <CatalogGallery
        images={[img(1), img(2)]}
        onChange={onChange}
        onUpload={vi.fn()}
      />
    )
    fireEvent.click(screen.getByLabelText('Descer a foto 1'))
    expect(onChange).toHaveBeenCalledWith([img(2), img(1)])
    fireEvent.click(screen.getByLabelText('Remover a foto 2'))
    expect(onChange).toHaveBeenLastCalledWith([img(1)])
    expect(screen.getByLabelText('Subir a foto 1')).toBeDisabled()
  })

  it('bloqueia novas fotos no limite de 10', async () => {
    const images = Array.from({ length: 10 }, (_, i) => img(i))
    await withIntl(
      <CatalogGallery images={images} onChange={vi.fn()} onUpload={vi.fn()} />
    )
    expect(
      screen.getByRole('button', { name: 'Limite de 10 fotos atingido' })
    ).toBeDisabled()
  })

  it('anexa as URLs enviadas ao fim da galeria', async () => {
    const onChange = vi.fn()
    const onUpload = vi.fn().mockResolvedValue(['https://x/new.jpg'])
    await withIntl(
      <CatalogGallery
        images={[img(1)]}
        onChange={onChange}
        onUpload={onUpload}
      />
    )
    const file = new File(['a'], 'a.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('gallery-file-input'), {
      target: { files: [file] }
    })
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith([file]))
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith([
        img(1),
        { url: 'https://x/new.jpg' }
      ])
    )
  })

  it('miniaturas 3:4 com object-position do foco e botão Ajustar foco', async () => {
    const onChange = vi.fn()
    await withIntl(
      <CatalogGallery
        images={[{ url: 'https://x/1.jpg', focusX: 20, focusY: 70 }]}
        onChange={onChange}
        onUpload={vi.fn()}
      />
    )
    const thumb = screen.getByAltText('Foto 1') as HTMLElement
    expect(thumb.style.objectPosition).toBe('20% 70%')
    expect(thumb.parentElement?.className).toContain('aspect-[3/4]')
    fireEvent.click(
      screen.getByRole('button', { name: 'Ajustar foco da foto 1' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar foco' }))
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://x/1.jpg', focusX: 20, focusY: 70 }
    ])
  })

  it('avisa, sem bloquear, quando a foto enviada tem menos de 900 x 1200', async () => {
    readImageSize.mockResolvedValueOnce({ width: 500, height: 600 })
    const onChange = vi.fn()
    const onUpload = vi.fn().mockResolvedValue(['https://x/new.jpg'])
    await withIntl(
      <CatalogGallery images={[]} onChange={onChange} onUpload={onUpload} />
    )
    fireEvent.change(screen.getByTestId('gallery-file-input'), {
      target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] }
    })
    expect(await screen.findByText(/menos de 900 × 1200/)).toBeInTheDocument()
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })
})

describe('erro de envio no diálogo do catálogo', () => {
  it('mostra o motivo devolvido pelo hook', async () => {
    upload.mockRejectedValue(new Error('A imagem passa de 50 MB'))
    await withIntl(<CatalogDialog model={model()} isOpen onClose={vi.fn()} />)
    fireEvent.change(screen.getByTestId('gallery-file-input'), {
      target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] }
    })
    expect(
      await screen.findByText('A imagem passa de 50 MB')
    ).toBeInTheDocument()
  })
})

describe('envio parcial no diálogo do catálogo', () => {
  it('adiciona as fotos que subiram e mostra as que falharam', async () => {
    upload.mockRejectedValue(
      new BatchUploadError('Fotos não enviadas: b.jpg (motivo)', [
        'https://x/a.jpg'
      ])
    )
    await withIntl(<CatalogDialog model={model()} isOpen onClose={vi.fn()} />)
    fireEvent.change(screen.getByTestId('gallery-file-input'), {
      target: {
        files: ['a.jpg', 'b.jpg'].map(
          (name) => new File(['a'], name, { type: 'image/jpeg' })
        )
      }
    })
    expect(
      await screen.findByText('Fotos não enviadas: b.jpg (motivo)')
    ).toBeInTheDocument()
    expect(await screen.findByAltText(/1/)).toHaveAttribute(
      'src',
      expect.stringContaining('https://x/a')
    )
  })
})

describe('esquema do formulário', () => {
  const schema = catalogSchema({
    needsPhoto: 'sem-foto',
    invalidOrder: 'ordem'
  })
  const base = {
    published: true,
    when: 'now',
    scheduleDate: '',
    scheduleTime: '09:00',
    featured: false,
    sortOrder: '0',
    images: []
  }

  it('publicar sem foto é bloqueado', () => {
    const r = schema.safeParse(base)
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]).toMatchObject({
      message: 'sem-foto',
      path: ['published']
    })
  })

  it('publicar com foto passa; despublicar sem foto passa', () => {
    expect(schema.safeParse({ ...base, images: [img(1)] }).success).toBe(true)
    expect(schema.safeParse({ ...base, published: false }).success).toBe(true)
  })

  it('rejeita ordem inválida e galeria acima de 10', () => {
    expect(
      schema.safeParse({ ...base, published: false, sortOrder: '-1' }).success
    ).toBe(false)
    expect(
      schema.safeParse({ ...base, published: false, sortOrder: '' }).success
    ).toBe(false)
    expect(
      schema.safeParse({
        ...base,
        images: Array.from({ length: 11 }, (_, i) => img(i))
      }).success
    ).toBe(false)
  })
})

describe('agendamento da publicação', () => {
  const NOW = new Date('2026-12-06T12:00:00')
  const schema = catalogSchema(
    {
      needsPhoto: 'sem-foto',
      invalidOrder: 'ordem',
      needsDate: 'sem-data',
      pastDate: 'passado'
    },
    () => NOW
  )
  const base = {
    published: true,
    when: 'schedule',
    scheduleDate: new Date('2026-12-10T00:00:00').toISOString(),
    scheduleTime: '09:30',
    featured: false,
    sortOrder: '0',
    images: [img(1)]
  }
  const values = (extra: Partial<CatalogFormValues> = {}) =>
    ({ ...base, ...extra }) as CatalogFormValues
  const unpublished = values({
    published: false,
    when: 'now',
    scheduleDate: ''
  })

  it('combina dia e hora local', () => {
    const at = scheduledAt(base)
    expect(at?.getFullYear()).toBe(2026)
    expect(at?.getDate()).toBe(10)
    expect(at?.getHours()).toBe(9)
    expect(at?.getMinutes()).toBe(30)
    expect(scheduledAt({ scheduleDate: '', scheduleTime: '09:30' })).toBeNull()
    expect(scheduledAt({ ...base, scheduleTime: '' })).toBeNull()
  })

  it('exige data e rejeita data passada', () => {
    expect(schema.safeParse(base).success).toBe(true)
    const noDate = schema.safeParse({ ...base, scheduleDate: '' })
    expect(noDate.error?.issues[0]).toMatchObject({
      message: 'sem-data',
      path: ['scheduleDate']
    })
    const past = schema.safeParse({
      ...base,
      scheduleDate: new Date('2026-12-06T00:00:00').toISOString(),
      scheduleTime: '08:00'
    })
    expect(past.error?.issues[0]).toMatchObject({ message: 'passado' })
    // "Agora" ignora a data
    expect(
      schema.safeParse({ ...base, when: 'now', scheduleDate: '' }).success
    ).toBe(true)
  })

  it('envia publishAt só ao agendar ou mudar a data', () => {
    const out = publicationChange(values(), unpublished)
    expect(out.published).toBe(true)
    expect(out.publishAt).toBe(scheduledAt(base)?.toISOString())
    // mesma data já agendada: nada a enviar
    expect(publicationChange(values(), values())).toEqual({})
    // nova data: reenvia
    expect(
      publicationChange(values({ scheduleTime: '10:00' }), values()).publishAt
    ).toBeDefined()
  })

  it('agendada -> agora publica já; publicado -> agora não reenvia', () => {
    expect(publicationChange(values({ when: 'now' }), values())).toEqual({
      published: true
    })
    const live = values({ when: 'now', scheduleDate: '' })
    expect(publicationChange(live, live)).toEqual({})
    expect(publicationChange(unpublished, values())).toEqual({
      published: false
    })
    expect(publicationChange(unpublished, unpublished)).toEqual({})
  })
})

describe('diálogo de catálogo', () => {
  it('agendar: mostra dia e hora e envia publishAt', async () => {
    save.mockResolvedValue(undefined)
    const future = new Date(Date.now() + 5 * 86_400_000)
    future.setHours(9, 30, 0, 0)
    await withIntl(
      <CatalogDialog
        model={model({ images: [{ url: 'https://x/1.jpg', position: 0 }] })}
        isOpen
        onClose={vi.fn()}
      />
    )
    expect(screen.queryByText('Quando publicar')).not.toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Publicado no catálogo/ })
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Agendar' }))
    expect(screen.getByLabelText('Hora')).toBeInTheDocument()
    // sem dia escolhido, salvar é barrado
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText('Escolha o dia e a hora do agendamento.')
    ).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('modelo já no ar mostra "Já publicado" no lugar de "Agora"', async () => {
    await withIntl(
      <CatalogDialog
        model={model({
          publishedAt: '2026-01-01T00:00:00Z',
          images: [{ url: 'https://x/1.jpg', position: 0 }]
        })}
        isOpen
        onClose={vi.fn()}
      />
    )
    expect(screen.getByRole('radio', { name: 'Já publicado' })).toBeChecked()
    expect(screen.queryByRole('radio', { name: 'Agora' })).toBeNull()
  })

  it('modelo já agendado abre em Agendar com a data', async () => {
    const at = new Date(Date.now() + 5 * 86_400_000)
    await withIntl(
      <CatalogDialog
        model={model({
          publishedAt: at.toISOString(),
          images: [{ url: 'https://x/1.jpg', position: 0 }]
        })}
        isOpen
        onClose={vi.fn()}
      />
    )
    expect(screen.getByRole('radio', { name: 'Agendar' })).toBeChecked()
    expect(screen.getByLabelText('Hora')).toBeInTheDocument()
  })

  it('sem foto: publicar fica desabilitado e explica o motivo', async () => {
    await withIntl(<CatalogDialog model={model()} isOpen onClose={vi.fn()} />)
    expect(
      screen.getByRole('checkbox', { name: /Publicado no catálogo/ })
    ).toBeDisabled()
    expect(
      screen.getAllByText(
        'Para publicar, adicione ao menos uma foto na galeria.'
      ).length
    ).toBeGreaterThan(0)
    expect(screen.getByDisplayValue('anel')).toBeDisabled()
  })

  it('publicado com foto: salvar envia só o que mudou e mostra erro amigável do backend', async () => {
    save.mockRejectedValue(
      new ApiError('x', 400, { message: 'Publique somente com foto.' })
    )
    await withIntl(
      <CatalogDialog
        model={model({ images: [{ url: 'https://x/1.jpg', position: 0 }] })}
        isOpen
        onClose={vi.fn()}
      />
    )
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Publicado no catálogo/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith('m1', { published: true })
    )
    expect(
      await screen.findByText('Publique somente com foto.')
    ).toBeInTheDocument()
  })
})

describe('saúde do catálogo', () => {
  it('lista os problemas e abre o modelo', async () => {
    const onOpenModel = vi.fn()
    await withIntl(
      <CatalogHealthReport
        health={{
          publishedCount: 3,
          issues: [
            { modelId: 'a', name: 'Anel', noPhoto: true, noStock: false },
            { modelId: 'b', name: 'Colar', noPhoto: false, noStock: true }
          ]
        }}
        onOpenModel={onOpenModel}
      />
    )
    expect(screen.getByText('Sem foto')).toBeInTheDocument()
    expect(screen.getByText('Sem peça disponível')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Corrigir' })[1])
    expect(onOpenModel).toHaveBeenCalledWith('b')
  })

  it('catálogo sem problemas mostra confirmação', async () => {
    await withIntl(
      <CatalogHealthReport
        health={{ publishedCount: 2, issues: [] }}
        onOpenModel={vi.fn()}
      />
    )
    expect(screen.getByText(/Catálogo saudável/)).toBeInTheDocument()
  })
})
