import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartRuleDto } from '@/api/model'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { cartRuleFixture } from './fixtures'
import { CartRulesTable } from './cart-rules-table'

const h = vi.hoisted(() => ({ items: [] as CartRuleDto[] }))

vi.mock('@/hooks/use-cart-rules', () => ({
  useCartRulesPage: () => ({
    data: { items: h.items, total: h.items.length, page: 1, limit: 50 },
    isLoading: false,
    isFetching: false
  })
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: vi.fn()
}))

type Col = {
  accessorKey: string
  header: string
  cell?: (ctx: unknown) => React.ReactNode
}
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: {
    data: CartRuleDto[]
    columns: Col[]
    renderDetail: (row: CartRuleDto, ctx: object) => React.ReactNode
  }) => (
    <div>
      <div data-testid="head">
        {props.columns.map((c) => (
          <span key={c.accessorKey}>{c.header}</span>
        ))}
      </div>
      {props.data.map((row) => (
        <div key={row.id} data-testid="row">
          {props.columns.map((col) => (
            <span key={col.accessorKey} data-col={col.accessorKey}>
              {col.cell
                ? col.cell({
                    getValue: () => (row as never)[col.accessorKey],
                    row: { original: row }
                  })
                : String((row as never)[col.accessorKey])}
            </span>
          ))}
        </div>
      ))}
      {props.data[0] && (
        <div data-testid="detail">{props.renderDetail(props.data[0], {})}</div>
      )}
    </div>
  )
}))

const messages = await loadMessages('pt')
const renderTable = () =>
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <TooltipProvider>
        <CartRulesTable
          onEdit={vi.fn()}
          onEnd={vi.fn()}
          onDuplicate={vi.fn()}
        />
      </TooltipProvider>
    </NextIntlClientProvider>
  )

describe('CartRulesTable', () => {
  beforeEach(() => {
    h.items = [cartRuleFixture()]
  })

  it('tem as colunas Nome, Tipo, Código, Estado, Janela e Usos', () => {
    renderTable()
    const head = screen.getByTestId('head')
    for (const title of [
      'Nome',
      'Tipo',
      'Código',
      'Estado',
      'Janela',
      'Usos'
    ]) {
      expect(head).toHaveTextContent(title)
    }
  })

  it('mostra estado em chip, tipo, código, janela e usos (consumidos / reservados / limite)', () => {
    const { container } = renderTable()
    const cell = (col: string) =>
      container.querySelector(`[data-testid="row"] [data-col="${col}"]`)
    expect(cell('name')).toHaveTextContent('Natal 10%')
    expect(cell('kind')).toHaveTextContent('Desconto no pedido')
    expect(cell('code')).toHaveTextContent('NATAL10')
    expect(
      cell('status')?.querySelector('[data-status="ACTIVE"]')
    ).toHaveTextContent('Ativa')
    expect(cell('window')?.textContent).toMatch(/01\/12\/2026.*31\/12\/2026/)
    expect(cell('usage')).toHaveTextContent('4 / 1 / 50')
  })

  it('mostra a campanha em chip e traço quando não há', () => {
    h.items = [
      cartRuleFixture({ campaignId: 'c1', campaignName: 'Natal Preciosas' }),
      cartRuleFixture({ id: 'r2', campaignId: null, campaignName: null })
    ]
    const { container } = renderTable()
    expect(screen.getByTestId('head')).toHaveTextContent('Campanha')
    const rows = container.querySelectorAll('[data-testid="row"]')
    expect(
      rows[0].querySelector(
        '[data-col="campaignName"] [data-testid="campaign-chip"]'
      )
    ).toHaveTextContent('Natal Preciosas')
    expect(rows[1].querySelector('[data-testid="campaign-chip"]')).toBeNull()
  })

  it('sem código a regra é automática; sem limite o limite é traço', () => {
    h.items = [
      cartRuleFixture({
        code: null,
        kind: 'BUNDLE',
        maxUses: null,
        usage: { consumed: 0, reserved: 0, remaining: null, perCustomer: null }
      })
    ]
    const { container } = renderTable()
    expect(container.querySelector('[data-col="code"]')).toHaveTextContent(
      'Automática'
    )
    expect(container.querySelector('[data-col="kind"]')).toHaveTextContent(
      'Combo'
    )
    expect(container.querySelector('[data-col="usage"]')).toHaveTextContent(
      '0 / 0 / —'
    )
  })

  it('o painel de detalhe traz o resumo da regra selecionada', () => {
    renderTable()
    const detail = screen.getByTestId('detail')
    expect(detail).toHaveTextContent('Natal 10%')
    expect(detail).toHaveTextContent('NATAL10')
  })
})
