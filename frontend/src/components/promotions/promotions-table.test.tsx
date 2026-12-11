import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PromotionDto } from '@/api/model'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { promotionFixture } from './fixtures'
import { PromotionsTable } from './promotions-table'

const h = vi.hoisted(() => ({
  items: [] as PromotionDto[],
  params: [] as unknown[]
}))

vi.mock('@/hooks/use-promotions', () => ({
  usePromotionsPage: (p: unknown) => {
    h.params.push(p)
    return {
      data: { items: h.items, total: h.items.length, page: 1, limit: 50 },
      isLoading: false,
      isFetching: false
    }
  }
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: vi.fn()
}))

type Col = {
  accessorKey: string
  header: string
  cell?: (ctx: unknown) => React.ReactNode
}
// DataTable simplificada: cabeçalhos, células, item mobile e o painel da 1ª linha.
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: {
    data: PromotionDto[]
    columns: Col[]
    renderDetail: (row: PromotionDto, ctx: object) => React.ReactNode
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

function renderTable() {
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <TooltipProvider>
        <PromotionsTable
          onEdit={vi.fn()}
          onEnd={vi.fn()}
          onDuplicate={vi.fn()}
        />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
}

describe('PromotionsTable', () => {
  beforeEach(() => {
    h.items = [promotionFixture()]
  })

  it('tem as colunas Nome, Estado, Janela, Alvos e Consumo', () => {
    renderTable()
    const head = screen.getByTestId('head')
    for (const title of ['Nome', 'Estado', 'Janela', 'Alvos', 'Consumo']) {
      expect(head).toHaveTextContent(title)
    }
  })

  it('mostra o estado em chip, os alvos e consumidas/reservadas/limite', () => {
    const { container } = renderTable()
    const cell = (col: string) =>
      container.querySelector(`[data-testid="row"] [data-col="${col}"]`)
    expect(cell('name')).toHaveTextContent('Natal')
    expect(
      cell('status')?.querySelector('[data-status="ACTIVE"]')
    ).toHaveTextContent('Ativa')
    expect(cell('targets')).toHaveTextContent('Brinco Lua')
    expect(cell('usage')).toHaveTextContent('2 / 1 / 10')
    expect(cell('window')?.textContent).toMatch(/01\/12\/2026.*31\/12\/2026/)
  })

  it('mostra a campanha em chip e traço quando não há', () => {
    h.items = [
      promotionFixture({ campaignId: 'c1', campaignName: 'Natal Preciosas' }),
      promotionFixture({ id: 'p2', campaignId: null, campaignName: null })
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
    expect(
      rows[1].querySelector('[data-col="campaignName"]')
    ).toHaveTextContent('—')
  })

  it('alvo por categoria e catálogo todo têm rótulo; sem limite o consumo é traço', () => {
    h.items = [
      promotionFixture({
        kind: 'PERCENT_OFF',
        targets: [
          {
            id: 't2',
            productModelId: null,
            productModelName: null,
            categoryId: 'c1',
            categoryName: 'Brincos',
            basePrice: null,
            value: '10.00',
            unitLimit: null,
            consumed: 0,
            reserved: 0,
            remaining: null
          },
          {
            id: 't3',
            productModelId: null,
            productModelName: null,
            categoryId: null,
            categoryName: null,
            basePrice: null,
            value: '5.00',
            unitLimit: null,
            consumed: 0,
            reserved: 0,
            remaining: null
          }
        ]
      })
    ]
    const { container } = renderTable()
    const targets = container.querySelector('[data-col="targets"]')
    expect(targets).toHaveTextContent('Brincos')
    expect(targets).toHaveTextContent('Catálogo todo')
    expect(container.querySelector('[data-col="usage"]')).toHaveTextContent('—')
  })

  it('o painel de detalhe traz o resumo da promoção selecionada', () => {
    renderTable()
    const detail = screen.getByTestId('detail')
    expect(detail).toHaveTextContent('Natal')
    expect(detail).toHaveTextContent('Brinco Lua')
  })
})
