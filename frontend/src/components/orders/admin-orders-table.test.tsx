import { render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { AdminOrderDto } from '@/api/model'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'
import { AdminOrdersTable } from './admin-orders-table'

let locale = 'pt'
vi.mock('next-intl', () => ({
  useLocale: () => locale,
  useTranslations: () => (key: string) => key
}))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }))

const order = (over: Partial<AdminOrderDto> = {}): AdminOrderDto => ({
  id: 'l1',
  code: 'K7M2QX',
  productName: 'Brinco Lua',
  itemCount: 1,
  itemsSummary: '1x Brinco Lua',
  total: '10.00',
  status: 'NEW',
  assignedTo: 'RESELLER',
  assignedBy: 'NEAREST',
  distanceKm: 12.4,
  resellerId: 'r1',
  resellerName: 'Rev Teste',
  createdAt: '2026-12-05T10:00:00Z',
  contactedAt: null,
  waOpenedAt: null,
  customer: {
    id: 'c1',
    name: 'Maria Teste',
    email: 'maria@example.com',
    cpfMask: '***.***.***-25'
  },
  ...over
})

let items: AdminOrderDto[] = []
let params: unknown[] = []
let tableSorting: { id: string; desc: boolean }[] = []
let sortable: Record<string, boolean | undefined> = {}
vi.mock('@/hooks/use-orders', () => ({
  useOrdersPage: (p: unknown) => {
    params.push(p)
    return {
      data: { items, total: items.length },
      isLoading: false,
      isFetching: false
    }
  },
  useUpdateOrderStatus: () => ({ mutate: vi.fn() })
}))
vi.mock('@/hooks/use-users', () => ({
  useResellerFilter: () => ({ options: [], onSearch: vi.fn() })
}))

// DataTable simplificada: renderiza as células das colunas e expõe a busca/modo servidor.
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: {
    data: AdminOrderDto[]
    columns: {
      accessorKey: string
      enableSorting?: boolean
      cell?: (ctx: unknown) => React.ReactNode
    }[]
    searchPlaceholder?: string
    server?: { onQueryChange: (q: unknown) => void }
  }) => {
    sortable = Object.fromEntries(
      props.columns.map((c) => [c.accessorKey, c.enableSorting])
    )
    // a tabela real só avisa o servidor depois de montar (uma vez)
    useEffect(() => {
      props.server?.onQueryChange({
        pageIndex: 0,
        pageSize: 50,
        sorting: tableSorting,
        columnFilters: [],
        globalFilter: ' brinco '
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return (
      <div>
        <input placeholder={props.searchPlaceholder} />
        {props.data.map((row) => (
          <div key={row.id} data-testid="row">
            {props.columns.map((col) => (
              <span key={col.accessorKey} data-col={col.accessorKey}>
                {col.cell?.({
                  getValue: () => (row as never)[col.accessorKey],
                  row: { original: row }
                })}
              </span>
            ))}
          </div>
        ))}
      </div>
    )
  }
}))

describe('AdminOrdersTable', () => {
  it('mostra a atribuição legível e a distância com vírgula', () => {
    locale = 'pt'
    items = [order()]
    const { container } = render(<AdminOrdersTable />)
    expect(
      container.querySelector('[data-col="assignedBy"]')?.textContent
    ).toBe('assignedBy.NEAREST')
    expect(
      container.querySelector('[data-col="distanceKm"]')?.textContent
    ).toBe('12,4 km')
  })

  it('mostra o resumo dos itens (com a contagem e o texto completo no title) e o total em reais', () => {
    items = [
      order({
        itemCount: 2,
        itemsSummary: '2x Brinco Lua, 1x Colar Sol',
        total: '110.00'
      })
    ]
    const { container } = render(<AdminOrdersTable />)
    const cell = container.querySelector('[data-col="itemsSummary"]')
    expect(cell?.textContent).toContain('2x Brinco Lua, 1x Colar Sol')
    expect(cell?.querySelector('[title]')?.getAttribute('title')).toBe(
      '2x Brinco Lua, 1x Colar Sol'
    )
    expect(cell?.textContent).toMatch(/2x Brinco Lua, 1x Colar Sol\s*2$/)
    const total = container.querySelector('[data-col="total"]')?.textContent
    expect((total ?? '').replace(/\s/g, ' ')).toBe('R$ 110,00')
  })

  it('pedido de um item não mostra a contagem', () => {
    items = [order()]
    const { container } = render(<AdminOrdersTable />)
    expect(
      container.querySelector('[data-col="itemsSummary"]')?.textContent
    ).toBe('1x Brinco Lua')
  })

  it('sem revendedora: distância vira traço e a atribuição é a de falta', () => {
    items = [
      order({
        assignedTo: 'ADMIN',
        assignedBy: 'FALLBACK_ADMIN',
        distanceKm: null,
        resellerId: null,
        resellerName: null
      })
    ]
    const { container } = render(<AdminOrdersTable />)
    expect(
      container.querySelector('[data-col="assignedBy"]')?.textContent
    ).toBe('assignedBy.FALLBACK_ADMIN')
    expect(
      container.querySelector('[data-col="distanceKm"]')?.textContent
    ).toBe('—')
  })

  it('pedido pelo link tem rótulo de atribuição nos dois idiomas', () => {
    expect(pt.AdminOrders.assignedBy.CATALOG_LINK).toBe('Link da revendedora')
    expect(en.AdminOrders.assignedBy.CATALOG_LINK).toBe('Reseller link')
  })

  it('placeholder da busca é o texto de busca (sem texto provisório)', () => {
    items = []
    render(<AdminOrdersTable />)
    expect(screen.getByPlaceholderText('search')).toBeTruthy()
  })

  it('a busca da tabela vai ao servidor como `search`', () => {
    items = []
    params = []
    render(<AdminOrdersTable />)
    expect(params.at(-1)).toMatchObject({
      page: 1,
      limit: 50,
      search: 'brinco'
    })
  })

  it('só a coluna Status é ordenável, e ordenar por ela vai ao servidor como sort=status', () => {
    items = []
    params = []
    tableSorting = [{ id: 'status', desc: false }]
    render(<AdminOrdersTable />)
    expect(sortable.status).not.toBe(false)
    for (const [key, enabled] of Object.entries(sortable)) {
      if (key !== 'status') expect(enabled).toBe(false)
    }
    expect(params.at(-1)).toMatchObject({ sort: 'status' })
    tableSorting = []
  })
})
