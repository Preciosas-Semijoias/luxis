import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomerPageResponseDto } from '@/api/model'
import { AdminCustomersPage } from './admin-customers-page'
import { CustomersTable } from './customers-table'

type Role = 'ADMIN' | 'ASSISTANT' | 'RESELLER' | undefined
let role: Role = 'ADMIN'

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: role ? { role } : null })
}))
vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  useCreateIntent: () => undefined
}))
vi.mock('@/components/layout/page-shell', () => ({
  HeaderActions: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('@/components/kpi/kpi-strip', () => ({
  KpiStripBody: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('@/components/kpi/screens/registry-kpis', () => ({
  CustomersKpis: () => <div data-testid="kpis" />
}))

type Item = CustomerPageResponseDto['items'][number]
const customer = (over: Partial<Item> = {}): Item =>
  ({
    id: 'c1',
    name: { value: 'Maria Teste' },
    phone: { value: '11987654321' },
    email: 'maria@example.com',
    cpfMask: '***.***.***-25',
    status: 'ACTIVE',
    purchaseCount: 2,
    totalSpent: '100',
    lastPurchase: null,
    ...over
  }) as unknown as Item

let items: Item[] = []
vi.mock('@/hooks/use-customers', () => ({
  useCustomersPage: () => ({
    data: { items, total: items.length },
    isLoading: false,
    isFetching: false
  }),
  useCreateCustomer: () => ({ mutate: vi.fn() }),
  useUpdateCustomer: () => ({ mutate: vi.fn() })
}))
vi.mock('@/hooks/use-sales', () => ({
  useSalesPage: () => ({ data: { items: [] }, isLoading: false })
}))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }))

type ColumnLike = {
  id?: string
  accessorKey?: string
  accessorFn?: (row: unknown) => unknown
  cell?: (ctx: unknown) => React.ReactNode
}
let captured: {
  columnVisibility?: Record<string, boolean>
  storageKey?: string
  actions: string[]
} = { actions: [] }
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: {
    data: Item[]
    columns: ColumnLike[]
    storageKey?: string
    initialColumnVisibility?: Record<string, boolean>
    rowActions?: (row: Item) => { id: string }[]
  }) => {
    captured = {
      columnVisibility: props.initialColumnVisibility,
      storageKey: props.storageKey,
      actions: props.data[0]
        ? (props.rowActions?.(props.data[0]) ?? []).map((a) => a.id)
        : []
    }
    const visible = props.columns.filter(
      (c) => props.initialColumnVisibility?.[c.id ?? ''] !== false
    )
    return (
      <div>
        {props.data.map((row) => (
          <div key={row.id} data-testid="row">
            {visible.map((col) => (
              <span key={col.id ?? col.accessorKey} data-col={col.id}>
                {col.cell?.({
                  getValue: () =>
                    col.accessorFn
                      ? col.accessorFn(row)
                      : (row as never)[(col.accessorKey ?? col.id) as never],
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

describe('Clientes do admin', () => {
  beforeEach(() => {
    role = 'ADMIN'
    items = [customer()]
  })

  it.each(['ADMIN', 'ASSISTANT'] as const)(
    '%s vê e-mail, CPF mascarado e situação; nunca o CPF inteiro',
    (r) => {
      role = r
      const { container } = render(<AdminCustomersPage />)
      expect(captured.columnVisibility).toMatchObject({
        email: true,
        cpfMask: true,
        status: true
      })
      expect(container.textContent).toContain('maria@example.com')
      expect(container.textContent).toContain('***.***.***-25')
      expect(container.textContent).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/)
      expect(container.textContent).not.toMatch(/\d{11}/)
    }
  )

  it('é só leitura: sem KPIs de carteira, sem "nova venda" e sem editar', () => {
    render(<AdminCustomersPage />)
    expect(screen.queryByTestId('kpis')).toBeNull()
    expect(captured.storageKey).toBe('admin-customers')
    expect(captured.actions).toEqual(['call', 'whatsapp'])
  })

  it.each([['RESELLER'], [undefined]] as [Role][])(
    'perfil %s não vê a página nem os campos',
    (r) => {
      role = r
      const { container } = render(<AdminCustomersPage />)
      expect(screen.getByText('adminOnly')).toBeTruthy()
      expect(container.textContent).not.toContain('maria@example.com')
      expect(container.textContent).not.toContain('***.***.***-25')
    }
  )

  it('a tabela da revendedora esconde e-mail, CPF e situação e mantém as ações', () => {
    role = 'RESELLER'
    render(<CustomersTable onEdit={vi.fn()} />)
    expect(captured.columnVisibility).toMatchObject({
      email: false,
      cpfMask: false,
      status: false,
      origin: false
    })
    expect(captured.storageKey).toBe('reseller-customers')
    expect(captured.actions).toEqual(['sale', 'call', 'whatsapp', 'edit'])
  })
})
