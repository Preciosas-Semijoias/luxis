import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import {
  QueryClient,
  QueryClientProvider,
  useQuery
} from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { publicationState, siteCatalogUrl } from '@/lib/catalog-page'
import { CatalogPage } from './catalog-page'

// O combobox (cmdk) precisa de APIs que o jsdom não traz.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)
Element.prototype.scrollIntoView = () => {}

let role: 'ADMIN' | 'ASSISTANT' = 'ADMIN'
vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { role } })
}))

type Model = Record<string, unknown> & { id: string }

// "Servidor" falso: as mutações o atualizam e a lista é lida dele.
const h = vi.hoisted(() => ({
  server: { models: [] as Model[] },
  sortOrder: vi.fn(),
  featured: vi.fn(),
  publication: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: { error: h.toastError, success: h.toastSuccess }
}))

vi.mock('@/api/product-models/product-models', () => ({
  useSetProductModelSortOrder: () => ({ mutateAsync: h.sortOrder }),
  useSetProductModelFeatured: () => ({ mutateAsync: h.featured }),
  useSetProductModelPublication: () => ({ mutateAsync: h.publication }),
  useReplaceProductModelImages: () => ({ mutateAsync: vi.fn() })
}))

vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => {
    const result = useQuery({
      queryKey: ['product-models'],
      queryFn: async () => ({ data: h.server.models, status: 200 })
    })
    return { ...result, data: result.data?.data, refetch: vi.fn() }
  }
}))

vi.mock('@/hooks/use-categories', () => ({
  useGetCategories: () => ({
    data: [
      { id: 'c1', name: { value: 'Anéis' }, status: 'ACTIVE' },
      { id: 'c2', name: { value: 'Colares' }, status: 'ACTIVE' },
      { id: 'c3', name: { value: 'Antigos' }, status: 'INACTIVE' }
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn()
  })
}))

let summary: { modelId: string; status: string; count: number }[] = []
vi.mock('@/hooks/use-products', () => ({
  useProductsSummary: () => ({ data: summary, isLoading: false })
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: vi.fn()
}))
vi.mock('@/components/models/catalog-dialog', () => ({
  CatalogDialog: ({
    model: selected,
    isOpen
  }: {
    model?: { id: string }
    isOpen: boolean
  }) => (isOpen ? <div data-testid="dialog">{selected?.id}</div> : null)
}))
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: { storageKey: string }) => (
    <div data-testid={props.storageKey} />
  )
}))

const past = '2026-01-01T10:00:00.000Z'
const future = new Date(Date.now() + 30 * 86_400_000).toISOString()
const photo = [{ url: 'https://x/1.jpg' }, { url: 'https://x/2.jpg' }]

function model(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: { value: name },
    slug: id,
    categoryId: 'c1',
    suggestedPrice: { value: '89.9' },
    status: 'ACTIVE',
    publishedAt: past,
    isFeatured: false,
    sortOrder: 0,
    images: photo,
    ...extra
  } as Model
}

/** Seed padrão: 5 destaques (1 não cabe na home), 2 comuns e 5 fora do site. */
function seedDefault() {
  const featured = [1, 2, 3, 4, 5].map((n) =>
    model(`f${n}`, `Destaque ${n}`, { isFeatured: true, sortOrder: n })
  )
  h.server.models = [
    ...featured,
    model('n1', 'Colar Comum', {
      categoryId: 'c2',
      sortOrder: 1,
      description: { value: 'Colar delicado' }
    }),
    model('n2', 'Anel Comum', { sortOrder: 2 }),
    model('draft', 'Pulseira Rascunho', { publishedAt: null }),
    model('sched', 'Brinco Agendado', { publishedAt: future }),
    model('nophoto', 'Anel Sem Foto', { images: [] }),
    model('nostock', 'Anel Sem Estoque'),
    model('arch', 'Anel Arquivado', { status: 'ARCHIVED' }),
    model('inactive', 'Anel Categoria Inativa', { categoryId: 'c3' })
  ]
  summary = [
    ...featured.map((m) => m.id),
    'n1',
    'n2',
    'draft',
    'sched',
    'nophoto',
    'arch',
    'inactive'
  ].map((modelId) => ({ modelId, status: 'IN_STOCK', count: 2 }))
}

async function renderPage() {
  const messages = await loadMessages('pt')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const view = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="pt" messages={messages as never}>
        <CatalogPage />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  await screen.findByRole('tablist')
  return view
}

const openTab = (name: RegExp | string) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 })

/** Nomes das peças de uma grade, na ordem em que aparecem. */
const namesIn = (list: HTMLElement) =>
  within(list)
    .getAllByRole('button', { name: /como a cliente vê/ })
    .map((b) =>
      (b.getAttribute('aria-label') ?? '').replace(
        /^Ver (.*) como a cliente vê$/,
        '$1'
      )
    )

const strip = () => screen.getByRole('list', { name: 'Peças em destaque' })

beforeEach(() => {
  role = 'ADMIN'
  vi.clearAllMocks()
  seedDefault()
  const apply =
    (patch: (m: Model, data: Record<string, unknown>) => Model) =>
    async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      h.server.models = h.server.models.map((m) =>
        m.id === id ? patch(m, data) : m
      )
    }
  h.sortOrder.mockImplementation(
    apply((m, d) => ({ ...m, sortOrder: d.sortOrder }))
  )
  h.featured.mockImplementation(
    apply((m, d) => ({ ...m, isFeatured: d.featured }))
  )
  h.publication.mockImplementation(
    apply((m) => ({ ...m, publishedAt: new Date().toISOString() }))
  )
})

describe('página Catálogo: previewer', () => {
  it('sem bloco de título nem faixa de KPIs: os contadores ficam nos rótulos das abas', async () => {
    await renderPage()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByText(/Veja o site como a cliente vê/)).toBeNull()
    const tabs = screen.getAllByRole('tab').map((el) => el.textContent)
    expect(tabs).toEqual([
      'Destaques (5)', // 5 destaques
      'Catálogo (7)', // 5 destaques + 2 comuns no site
      'Peça',
      'Fora do site (6)',
      'Lista'
    ])
  })

  it('layout: barra de abas fora da área rolável; o site rola dentro da moldura e o formulário de destaque fica no rodapé', async () => {
    await renderPage()
    const scroll = screen.getByTestId('device-scroll')
    expect(scroll.className).toContain('overflow-y-auto')
    // o cabeçalho do site e a barra de abas não estão dentro da área que rola
    expect(scroll.contains(screen.getByText('Preciosas Semijoias'))).toBe(false)
    expect(scroll.contains(screen.getByRole('tablist'))).toBe(false)
    // o conteúdo do site (a faixa de destaques) rola por dentro
    expect(scroll.contains(strip())).toBe(true)
    // o seletor de "pôr em destaque" fica fora da área rolável (rodapé fixo)
    const picker = screen.getByLabelText('Pôr outra peça em destaque')
    expect(scroll.contains(picker)).toBe(false)
    // o computador é escalado, não ganha rolagem horizontal
    fireEvent.click(screen.getByRole('button', { name: 'Computador' }))
    const frame = screen.getByRole('region', {
      name: 'Prévia da página inicial do site'
    })
    expect(frame.getAttribute('data-device')).toBe('desktop')
    expect(frame.getAttribute('data-width')).toBe('1024')
  })

  it('abas de lista rolam normalmente (sem moldura de aparelho)', async () => {
    await renderPage()
    openTab(/Fora do site/)
    expect(screen.queryByTestId('device-scroll')).toBeNull()
  })

  it('bloqueia quem não é ADMIN', async () => {
    role = 'ASSISTANT'
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale="pt"
          messages={(await loadMessages('pt')) as never}
        >
          <CatalogPage />
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
    expect(
      screen.getByText('Só a administradora gerencia o catálogo do site.')
    ).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})

describe('aba Destaques (home)', () => {
  it('mostra só os destaques que cabem (limite 4), na ordem do site, e avisa do excesso', async () => {
    await renderPage()
    expect(namesIn(strip())).toEqual([
      'Destaque 1',
      'Destaque 2',
      'Destaque 3',
      'Destaque 4'
    ])
    expect(screen.getByTestId('featured-fits').textContent).toBe(
      '4 de 4 lugares ocupados'
    )
    expect(
      screen.getByText(/1 destaque a mais não cabe na página inicial/)
    ).toBeTruthy()
    // o excedente aparece à parte, esmaecido
    expect(
      namesIn(
        screen.getByRole('list', {
          name: 'Em destaque, mas sem lugar na página inicial'
        })
      )
    ).toEqual(['Destaque 5'])
  })

  it('reordenar por botão grava só o sortOrder que mudou e o preview muda na hora (otimista)', async () => {
    await renderPage()
    const releases: (() => void)[] = []
    h.sortOrder.mockImplementation(
      () => new Promise<void>((resolve) => releases.push(resolve))
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Mover Destaque 1 para depois' })
    )
    await waitFor(() =>
      expect(namesIn(strip())).toEqual([
        'Destaque 2',
        'Destaque 1',
        'Destaque 3',
        'Destaque 4'
      ])
    )
    // a gravação ainda nem terminou: já mostra o resultado
    expect(h.sortOrder).toHaveBeenCalledWith({
      id: 'f2',
      data: { sortOrder: 1 }
    })
    expect(h.sortOrder).toHaveBeenCalledWith({
      id: 'f1',
      data: { sortOrder: 2 }
    })
    // quem já estava no lugar certo não é regravado
    expect(h.sortOrder).toHaveBeenCalledTimes(2)
    for (const release of releases) release()
    await waitFor(() =>
      expect(h.toastSuccess).toHaveBeenCalledWith('Ordem atualizada.')
    )
  })

  it('erro na gravação volta a ordem anterior e avisa', async () => {
    await renderPage()
    const fails: ((reason: Error) => void)[] = []
    h.sortOrder.mockImplementation(
      () => new Promise<void>((_, reject) => fails.push(reject))
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Mover Destaque 1 para depois' })
    )
    await waitFor(() => expect(namesIn(strip())[0]).toBe('Destaque 2'))
    for (const fail of fails) fail(new Error('falhou'))
    await waitFor(() =>
      expect(h.toastError).toHaveBeenCalledWith(
        'Não foi possível salvar a ordem. Voltamos como estava.'
      )
    )
    await waitFor(() =>
      expect(namesIn(strip())).toEqual([
        'Destaque 1',
        'Destaque 2',
        'Destaque 3',
        'Destaque 4'
      ])
    )
  })

  it('arrastar e soltar também grava a ordem', async () => {
    await renderPage()
    const items = within(strip()).getAllByRole('listitem')
    // arrasta o Destaque 3 para a posição do Destaque 1
    fireEvent.dragStart(items[2], { dataTransfer: { setData: vi.fn() } })
    fireEvent.dragOver(items[0])
    fireEvent.drop(items[0])
    await waitFor(() =>
      expect(namesIn(strip())).toEqual([
        'Destaque 3',
        'Destaque 1',
        'Destaque 2',
        'Destaque 4'
      ])
    )
    expect(h.sortOrder).toHaveBeenCalledWith({
      id: 'f3',
      data: { sortOrder: 1 }
    })
  })

  it('primeiro não sobe e o último não desce (dentro do grupo)', async () => {
    await renderPage()
    expect(
      (
        screen.getByRole('button', {
          name: 'Mover Destaque 1 para antes'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    // o último destaque é o 5 (fora da faixa): o 4 ainda desce
    expect(
      (
        screen.getByRole('button', {
          name: 'Mover Destaque 4 para depois'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false)
  })

  it('tirar destaque grava e libera lugar para o excedente', async () => {
    await renderPage()
    fireEvent.click(
      screen.getByRole('button', { name: 'Tirar destaque de Destaque 2' })
    )
    await waitFor(() =>
      expect(namesIn(strip())).toEqual([
        'Destaque 1',
        'Destaque 3',
        'Destaque 4',
        'Destaque 5'
      ])
    )
    expect(h.featured).toHaveBeenCalledWith({
      id: 'f2',
      data: { featured: false }
    })
    expect(screen.queryByText(/a mais não cabe/)).toBeNull()
  })

  it('pôr em destaque uma peça do site', async () => {
    await renderPage()
    fireEvent.click(
      screen.getByRole('combobox', { name: 'Pôr outra peça em destaque' })
    )
    fireEvent.click(await screen.findByRole('option', { name: /Anel Comum/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Pôr em destaque' }))
    await waitFor(() =>
      expect(h.featured).toHaveBeenCalledWith({
        id: 'n2',
        data: { featured: true }
      })
    )
  })

  it('"Controles de edição" desligado mostra o site limpo, como a cliente vê', async () => {
    await renderPage()
    expect(
      screen.getAllByRole('group', { name: /Controles de/ }).length
    ).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('switch', { name: 'Controles de edição' }))
    expect(
      screen.queryAllByRole('group', { name: /Controles de/ })
    ).toHaveLength(0)
  })
})

describe('alternância celular / computador', () => {
  it('celular: moldura de 390 px e 2 colunas; computador: 1024 px e 4 colunas', async () => {
    await renderPage()
    const frame = () =>
      screen.getByRole('region', { name: 'Prévia da página inicial do site' })
    expect(frame().getAttribute('data-device')).toBe('mobile')
    expect(frame().getAttribute('data-width')).toBe('390')
    // 10 px de borda de cada lado: a tela de dentro tem os 390 px do site (o cartão de 2 colunas cabe sem cortar)
    expect(frame().style.width).toBe('410px')
    expect(strip().getAttribute('data-columns')).toBe('2')
    expect(
      screen
        .getByRole('button', { name: 'Celular' })
        .getAttribute('aria-pressed')
    ).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Computador' }))
    expect(frame().getAttribute('data-device')).toBe('desktop')
    expect(frame().getAttribute('data-width')).toBe('1024')
    expect(strip().getAttribute('data-columns')).toBe('4')
    expect(
      screen
        .getByRole('button', { name: 'Computador' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })
})

describe('aba Catálogo', () => {
  const bulk = () => {
    h.server.models = [
      ...Array.from({ length: 14 }, (_, i) =>
        model(`a${i}`, `Anel ${String(i).padStart(2, '0')}`, {
          sortOrder: i + 1
        })
      ),
      model('col', 'Colar Lua', { categoryId: 'c2', sortOrder: 20 })
    ]
    summary = h.server.models.map((m) => ({
      modelId: m.id,
      status: 'IN_STOCK',
      count: 1
    }))
  }

  it('páginas de 12, categoria e busca como no site', async () => {
    bulk()
    await renderPage()
    openTab(/^Catálogo \(/)
    const grid = () => screen.getByRole('list', { name: 'Peças do catálogo' })
    expect(within(grid()).getAllByRole('listitem')).toHaveLength(12)
    expect(screen.getByTestId('catalog-count').textContent).toBe('15 peças')
    expect(screen.getByText('Página 1 de 2')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(within(grid()).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('Página 2 de 2')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Colares' }))
    expect(namesIn(grid())).toEqual(['Colar Lua'])
    expect(screen.queryByText(/Página . de/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'anel 07' }
    })
    expect(namesIn(grid())).toEqual(['Anel 07'])

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'nada disso' }
    })
    expect(screen.getByText('Nenhuma peça encontrada')).toBeTruthy()
  })

  it('só categorias com peça visível viram filtro; ordem: destaque, depois a manual', async () => {
    await renderPage()
    openTab(/^Catálogo \(/)
    // "Antigos" (categoria inativa) não vira filtro
    expect(screen.queryByRole('button', { name: 'Antigos' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Anéis' })).toBeTruthy()
    expect(
      namesIn(screen.getByRole('list', { name: 'Peças do catálogo' }))
    ).toEqual([
      'Destaque 1',
      'Destaque 2',
      'Destaque 3',
      'Destaque 4',
      'Destaque 5',
      'Colar Comum',
      'Anel Comum'
    ])
  })

  it('reordenar peças comuns grava o sortOrder do grupo (sem mexer nos destaques)', async () => {
    await renderPage()
    openTab(/^Catálogo \(/)
    fireEvent.click(
      screen.getByRole('button', { name: 'Mover Anel Comum para antes' })
    )
    await waitFor(() =>
      expect(
        namesIn(screen.getByRole('list', { name: 'Peças do catálogo' })).slice(
          5
        )
      ).toEqual(['Anel Comum', 'Colar Comum'])
    )
    expect(h.sortOrder).toHaveBeenCalledWith({
      id: 'n2',
      data: { sortOrder: 1 }
    })
    expect(h.sortOrder).toHaveBeenCalledWith({
      id: 'n1',
      data: { sortOrder: 2 }
    })
    expect(
      h.sortOrder.mock.calls.some(([arg]) => String(arg.id).startsWith('f'))
    ).toBe(false)
  })
})

describe('aba Peça', () => {
  it('abre a peça como a cliente vê e o botão "Quero esta peça" é só ilustrativo', async () => {
    await renderPage()
    openTab(/^Catálogo \(/)
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver Colar Comum como a cliente vê' })
    )
    expect(
      screen.getByRole('tab', { name: 'Peça' }).getAttribute('data-state')
    ).toBe('active')
    expect(
      screen.getByRole('heading', { level: 3, name: 'Colar Comum' })
    ).toBeTruthy()
    expect(screen.getByText(/R\$\s89,90/)).toBeTruthy()
    expect(screen.getByText('Colar delicado')).toBeTruthy()
    expect(screen.getByText('Categoria: Colares')).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: 'Quero esta peça'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    // galeria com 2 fotos
    expect(screen.getByRole('button', { name: 'Ver a foto 2' })).toBeTruthy()
    expect(screen.queryByText(/não aparece no site agora/)).toBeNull()
  })

  it('"Editar no catálogo" abre o diálogo do modelo', async () => {
    await renderPage()
    openTab(/^Catálogo \(/)
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver Anel Comum como a cliente vê' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Editar no catálogo' }))
    expect(screen.getByTestId('dialog').textContent).toBe('n2')
  })

  it('peça fora do site mostra o aviso com os motivos', async () => {
    await renderPage()
    openTab('Peça')
    fireEvent.click(screen.getByRole('combobox', { name: 'Peça' }))
    fireEvent.click(
      await screen.findByRole('option', { name: /Anel Sem Foto/ })
    )
    expect(
      screen.getByText('Esta peça não aparece no site agora: Sem foto.')
    ).toBeTruthy()
  })
})

describe('aba Fora do site', () => {
  it('lista cada peça com o motivo em português e inclui a saúde do catálogo', async () => {
    await renderPage()
    openTab(/Fora do site/)
    const reasons = (name: string) =>
      within(
        screen.getByRole('list', { name: `Motivos de ${name} não aparecer` })
      )
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    expect(reasons('Pulseira Rascunho')).toEqual(['Não publicado'])
    expect(reasons('Brinco Agendado')[0]).toMatch(/^Agendado para /)
    expect(reasons('Anel Sem Foto')).toEqual(['Sem foto'])
    expect(reasons('Anel Sem Estoque')).toEqual(['Sem peça disponível'])
    expect(reasons('Anel Arquivado')).toEqual(['Modelo arquivado'])
    expect(reasons('Anel Categoria Inativa')).toEqual(['Categoria inativa'])
    // relatório de saúde existente (publicado sem foto / sem peça)
    expect(
      screen.getByRole('region', { name: 'Saúde do catálogo' })
    ).toBeTruthy()
  })

  it('lista longa mostra 50 por vez e pede para mostrar mais', async () => {
    h.server.models = Array.from({ length: 60 }, (_, i) =>
      model(`d${i}`, `Rascunho ${i}`, { publishedAt: null })
    )
    summary = []
    await renderPage()
    openTab(/Fora do site/)
    expect(
      screen.getAllByRole('button', { name: /Resolver .* no catálogo/ })
    ).toHaveLength(50)
    fireEvent.click(
      screen.getByRole('button', { name: 'Mostrar mais (10 restantes)' })
    )
    expect(
      screen.getAllByRole('button', { name: /Resolver .* no catálogo/ })
    ).toHaveLength(60)
  })

  it('"Publicar agora" só para rascunho e agendado com foto; grava e tira da lista', async () => {
    await renderPage()
    openTab(/Fora do site/)
    expect(
      screen.queryByRole('button', { name: 'Publicar Anel Sem Foto agora' })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Publicar Anel Arquivado agora' })
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Publicar Brinco Agendado agora' })
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Publicar Pulseira Rascunho agora' })
    )
    await waitFor(() =>
      expect(h.publication).toHaveBeenCalledWith({
        id: 'draft',
        data: { published: true }
      })
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: 'Publicar Pulseira Rascunho agora'
        })
      ).toBeNull()
    )
  })

  it('"Agendar" só onde dá para publicar; "Reagendar" para a já agendada', async () => {
    await renderPage()
    openTab(/Fora do site/)
    expect(
      screen.queryByRole('button', {
        name: 'Agendar a publicação de Anel Sem Foto'
      })
    ).toBeNull()
    expect(
      screen.queryByRole('button', {
        name: 'Agendar a publicação de Anel Arquivado'
      })
    ).toBeNull()
    const scheduled = screen.getByRole('button', {
      name: 'Agendar a publicação de Brinco Agendado'
    })
    expect(scheduled.textContent).toBe('Reagendar')
    expect(
      screen.getByRole('button', {
        name: 'Agendar a publicação de Pulseira Rascunho'
      }).textContent
    ).toBe('Agendar')
  })

  it('agendar pede o dia, recusa vazio e grava publishAt futuro', async () => {
    await renderPage()
    openTab(/Fora do site/)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Agendar a publicação de Pulseira Rascunho'
      })
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agendar' }))
    expect(
      await within(dialog).findByText('Escolha o dia e a hora do agendamento.')
    ).toBeTruthy()
    expect(h.publication).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByText('Selecionar data'))
    const days = await screen.findAllByRole('gridcell')
    const future = days
      .map((cell) => cell.querySelector('button:not([disabled])'))
      .filter((b): b is HTMLButtonElement => b !== null)
    // um dia do fim do mês visível pode já ter passado: tenta do último ao primeiro
    fireEvent.click(future[future.length - 1])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agendar' }))
    await waitFor(() => expect(h.publication).toHaveBeenCalledTimes(1))
    const call = h.publication.mock.calls[0][0]
    expect(call.id).toBe('draft')
    expect(call.data.published).toBe(true)
    expect(new Date(call.data.publishAt).getTime()).toBeGreaterThan(Date.now())
  })

  it('"Resolver no catálogo" abre o diálogo; a aba Lista mantém a tabela', async () => {
    await renderPage()
    openTab(/Fora do site/)
    fireEvent.click(
      screen.getByRole('button', { name: 'Resolver Anel Sem Foto no catálogo' })
    )
    expect(screen.getByTestId('dialog').textContent).toBe('nophoto')
    openTab('Lista')
    expect(screen.getByTestId('admin-catalog')).toBeTruthy()
  })
})

describe('lib/catalog-page', () => {
  it('classifica a publicação', () => {
    const now = new Date('2026-06-01T00:00:00Z')
    expect(publicationState({ publishedAt: null }, now)).toBe('draft')
    expect(publicationState({ publishedAt: '2026-01-01T00:00:00Z' }, now)).toBe(
      'published'
    )
    expect(publicationState({ publishedAt: '2026-07-01T00:00:00Z' }, now)).toBe(
      'scheduled'
    )
  })

  it('monta o endereço no site', () => {
    expect(siteCatalogUrl('anel', 'https://exemplo.com.br//')).toBe(
      'https://exemplo.com.br/catalogo/anel'
    )
    expect(siteCatalogUrl('anel', '')).toBe(
      'http://localhost:3002/catalogo/anel'
    )
    expect(siteCatalogUrl('anel', 'javascript:alert(1)')).toBe(
      'http://localhost:3002/catalogo/anel'
    )
    expect(siteCatalogUrl(undefined, 'https://exemplo.com.br')).toBeNull()
  })
})
