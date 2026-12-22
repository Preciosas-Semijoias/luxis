import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { TooltipProvider } from '@/components/ui/tooltip'
import { describe, expect, it, vi } from 'vitest'
import {
  favoritesOf,
  mostFavoritedModel,
  topFavorited
} from '@/lib/favorites-indicator'
import type { PreviewItem, SitePreview } from '@/lib/catalog-preview'
import { loadMessages } from '@/lib/i18n/load-messages'
import { CategoriesDialog } from '@/components/models/categories-dialog'
import { CatalogTable } from '@/components/catalog/catalog-table'
import { FeaturedTab } from '@/components/catalog/preview/featured-tab'
import {
  PieceCard,
  type PreviewActions
} from '@/components/catalog/preview/piece-grid'
import { ModelsTable } from '@/components/models/models-table'
import { FavoritesCount } from './favorites-count'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)
Element.prototype.scrollIntoView = () => {}

// A tabela real é testada em outro lugar: aqui só importam colunas, dados e detalhe.
const table = vi.hoisted(() => ({
  props: null as null | {
    data: Record<string, unknown>[]
    columns: { id?: string; accessorKey?: string; enableSorting?: boolean }[]
    renderDetail: (row: unknown, ctx: unknown) => React.ReactNode
  }
}))
vi.mock('@/hooks/use-code-suggestion', () => ({
  useCategoryCodeSuggestion: () => undefined,
  useModelCodeSuggestion: () => undefined
}))
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: NonNullable<typeof table.props>) => {
    table.props = props
    return <div data-testid="table" />
  }
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: vi.fn()
}))
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn() })
}))
vi.mock('@/components/specs/model-comparison', () => ({
  ModelComparison: () => null
}))
vi.mock('@/components/specs/model-supplier-specs', () => ({
  ModelSupplierSpecs: () => null
}))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() })
}))
vi.mock('@/hooks/use-categories', () => ({ useCreateCategory: () => ({}) }))
vi.mock('@/api/categories/categories', () => ({
  useUpdateCategory: () => ({ mutateAsync: vi.fn(), isPending: false })
}))

async function withIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      {ui}
    </NextIntlClientProvider>
  )
}

const fav = (logged: number, anonymous: number) => ({
  logged,
  anonymous,
  total: logged + anonymous
})

const model = (
  id: string,
  name: string,
  categoryId: string,
  favorites?: ReturnType<typeof fav>
) =>
  ({
    id,
    name: { value: name },
    categoryId,
    suggestedPrice: { value: '10' },
    status: 'ACTIVE',
    publishedAt: null,
    isFeatured: false,
    sortOrder: 0,
    images: [],
    ...(favorites ? { favorites } : {})
  }) as never

const category = (
  id: string,
  name: string,
  favorites?: ReturnType<typeof fav>
) =>
  ({
    id,
    name: { value: name },
    status: 'ACTIVE',
    ...(favorites ? { favorites } : {})
  }) as never

describe('lib/favorites-indicator', () => {
  it('sem o campo conta como zero', () => {
    expect(favoritesOf(undefined)).toEqual(fav(0, 0))
    expect(favoritesOf({ favorites: fav(2, 3) }).total).toBe(5)
  })

  it('top 5: por total, empate por nome, ignora quem tem 0 e some se todos forem 0', () => {
    const items = [
      { name: 'F', favorites: fav(0, 0) },
      { name: 'B', favorites: fav(1, 1) },
      { name: 'A', favorites: fav(2, 0) },
      { name: 'C', favorites: fav(5, 5) },
      { name: 'D', favorites: fav(1, 0) },
      { name: 'E', favorites: fav(0, 3) },
      { name: 'G', favorites: fav(0, 1) }
    ]
    expect(topFavorited(items).map((i) => i.name)).toEqual([
      'C',
      'E',
      'A',
      'B',
      'D'
    ])
    expect(topFavorited(items.filter((i) => i.favorites.total === 0))).toEqual(
      []
    )
    expect(topFavorited([{ name: 'X' }])).toEqual([])
  })

  it('modelo mais favoritado da categoria', () => {
    const models = [
      model('a', 'Anel', 'c1', fav(1, 0)),
      model('b', 'Brinco', 'c1', fav(2, 2)),
      model('c', 'Colar', 'c2', fav(9, 9)),
      model('d', 'Dedal', 'c3', fav(0, 0))
    ] as unknown as Parameters<typeof mostFavoritedModel>[0]
    expect(
      (mostFavoritedModel(models, 'c1') as unknown as { id: string }).id
    ).toBe('b')
    expect(mostFavoritedModel(models, 'c3')).toBeNull()
  })
})

describe('FavoritesCount', () => {
  it('mostra o total e põe os dois números no tooltip (title) e no rótulo', async () => {
    await withIntl(<FavoritesCount source={{ favorites: fav(2, 3) }} />)
    const el = screen.getByRole('img')
    expect(el.textContent).toBe('5')
    expect(el.getAttribute('title')).toBe(
      '5 favoritos: 2 de clientes logadas e 3 de aparelhos anônimos'
    )
    expect(el.getAttribute('aria-label')).toBe(el.getAttribute('title'))
  })
})

describe('previewer', () => {
  const item = (over: Partial<PreviewItem>): PreviewItem =>
    ({
      id: 'm1',
      slug: 'a',
      name: 'Anel',
      price: '10.00',
      featured: false,
      images: [],
      ...over
    }) as PreviewItem

  it('o cartão mostra ♥ N com os dois números; sem o dado, nada', async () => {
    const a = await withIntl(
      <PieceCard item={item({ favorites: fav(1, 2) })} onOpen={() => {}} />
    )
    const counter = screen.getByTitle(/3 favoritos: 1 de clientes logadas/)
    expect(counter.textContent).toBe('3')
    a.unmount()
    await withIntl(<PieceCard item={item({})} onOpen={() => {}} />)
    expect(screen.queryByTitle(/favoritos:/)).toBeNull()
  })

  const actions: PreviewActions = {
    showControls: false,
    onMove: vi.fn(),
    onToggleFeatured: vi.fn(),
    onEdit: vi.fn(),
    onOpen: vi.fn()
  }
  const previewOf = (visible: PreviewItem[]): SitePreview => ({
    visible,
    hidden: []
  })

  it('destaque "mais favoritadas": top 5 em ordem; os demais ficam de fora', async () => {
    const visible = Array.from({ length: 7 }, (_, n) =>
      item({
        id: `m${n}`,
        slug: `s${n}`,
        name: `Peça ${n}`,
        favorites: fav(n, 0)
      })
    )
    await withIntl(
      <FeaturedTab
        preview={previewOf(visible)}
        device="desktop"
        actions={actions}
      />
    )
    const section = screen.getByRole('region', { name: 'Mais favoritadas' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      '1Peça 66',
      '2Peça 55',
      '3Peça 44',
      '4Peça 33',
      '5Peça 22'
    ])
    fireEvent.click(within(rows[0]).getByRole('button'))
    expect(actions.onOpen).toHaveBeenCalledWith(visible[6])
  })

  it('o destaque "mais favoritadas" some quando todos são 0 ou sem dado', async () => {
    await withIntl(
      <FeaturedTab
        preview={previewOf([
          item({ id: 'a', favorites: fav(0, 0) }),
          item({ id: 'b' })
        ])}
        device="desktop"
        actions={actions}
      />
    )
    expect(
      screen.queryByRole('region', { name: 'Mais favoritadas' })
    ).toBeNull()
  })
})

describe('tabelas do admin', () => {
  const columnIds = () =>
    (table.props?.columns ?? []).map((c) => c.id ?? c.accessorKey)

  it('modelos: coluna Favoritos ordenável pelo total; detalhe com o número', async () => {
    const models = [
      model('a', 'Anel', 'c1', fav(1, 0)),
      model('b', 'Brinco', 'c1', fav(2, 2))
    ]
    await withIntl(
      <ModelsTable
        models={models}
        categories={[category('c1', 'Anéis')]}
        summary={[]}
      />
    )
    expect(columnIds()).toContain('favorites')
    const column = table.props?.columns.find((c) => c.id === 'favorites')
    expect(column?.enableSorting).not.toBe(false)
    expect(table.props?.data.map((r) => r.favoritesTotal)).toEqual([1, 4])
    const detail = render(
      <NextIntlClientProvider
        locale="pt"
        messages={(await loadMessages('pt')) as never}
      >
        <TooltipProvider>
          {table.props?.renderDetail(table.props.data[1], {
            close: vi.fn(),
            next: vi.fn(),
            previous: vi.fn()
          })}
        </TooltipProvider>
      </NextIntlClientProvider>
    )
    expect(detail.container.textContent).toContain('4 (2 logadas, 2 anônimas)')
  })

  it('modelos: sem o dado (não admin) a coluna não existe', async () => {
    await withIntl(
      <ModelsTable
        models={[model('a', 'Anel', 'c1')]}
        categories={[category('c1', 'Anéis')]}
        summary={[]}
      />
    )
    expect(columnIds()).not.toContain('favorites')
  })

  it('catálogo: coluna Favoritos presente com o dado e ausente sem ele', async () => {
    const health = { issues: [] } as never
    const a = await withIntl(
      <CatalogTable
        models={[model('a', 'Anel', 'c1', fav(1, 1))]}
        categories={[category('c1', 'Anéis')]}
        summary={[]}
        health={health}
        onEdit={vi.fn()}
      />
    )
    expect(columnIds()).toContain('favorites')
    expect(table.props?.data[0].favoritesTotal).toBe(2)
    a.unmount()
    await withIntl(
      <CatalogTable
        models={[model('a', 'Anel', 'c1')]}
        categories={[category('c1', 'Anéis')]}
        summary={[]}
        health={health}
        onEdit={vi.fn()}
      />
    )
    expect(columnIds()).not.toContain('favorites')
  })
})

describe('CategoriesDialog', () => {
  const names = () =>
    screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.truncate')?.textContent)

  it('mostra ♥ da categoria, o modelo mais favoritado e ordena por favoritos', async () => {
    await withIntl(
      <CategoriesDialog
        isOpen
        onClose={() => {}}
        canCreate={false}
        canUpdate={false}
        categories={[
          category('c1', 'Anéis', fav(1, 0)),
          category('c2', 'Colares', fav(3, 4)),
          category('c3', 'Pulseiras', fav(0, 0))
        ]}
        models={[
          model('a', 'Anel Solitário', 'c1', fav(1, 0)),
          model('b', 'Colar Ponto', 'c2', fav(1, 1)),
          model('c', 'Colar Fio', 'c2', fav(2, 3))
        ]}
      />
    )
    expect(names()).toEqual(['Anéis', 'Colares', 'Pulseiras'])
    expect(screen.getByTitle(/7 favoritos: 3 de clientes logadas/)).toBeTruthy()
    expect(screen.getByText(/Mais favoritado: Colar Fio \(5\)/)).toBeTruthy()
    // Categoria sem favorito não mostra "mais favoritado".
    expect(screen.queryByText(/Mais favoritado: .*\(0\)/)).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Ordenar por favoritos' })
    )
    expect(names()).toEqual(['Colares', 'Anéis', 'Pulseiras'])
  })

  it('sem o dado (não admin) não há botão de ordenação nem contador', async () => {
    await withIntl(
      <CategoriesDialog
        isOpen
        onClose={() => {}}
        canCreate={false}
        canUpdate={false}
        categories={[category('c1', 'Anéis'), category('c2', 'Colares')]}
        models={[]}
      />
    )
    expect(
      screen.queryByRole('button', { name: 'Ordenar por favoritos' })
    ).toBeNull()
    expect(screen.queryByTitle(/favoritos:/)).toBeNull()
  })
})
