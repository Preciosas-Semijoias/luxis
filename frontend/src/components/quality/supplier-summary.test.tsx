import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { TooltipProvider } from '@/components/ui/tooltip'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { SupplierQualityDto } from '@/api/model'
import { SupplierSummary } from '@/components/quality/supplier-summary'
import pt from '@/messages/pt.json'

vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {}
  })) as unknown as typeof window.matchMedia
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

const supplier = (over: Partial<SupplierQualityDto>): SupplierQualityDto => ({
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  occurrences: 0,
  openCount: 0,
  overdueCount: 0,
  rebathedCount: 0,
  exchangedCount: 0,
  refundedCount: 0,
  lostCount: 0,
  averageDaysToResolve: null,
  totalCost: 0,
  itemsConferred: 0,
  itemsOutOfSpec: 0,
  avgWeightDeviationPct: null,
  avgAbsWeightDeviationPct: null,
  ...over
})

describe('SupplierSummary: conferência', () => {
  it('mostra itens conferidos, fora do combinado e desvio médio de peso', () => {
    render(
      <NextIntlClientProvider locale="pt" messages={pt}>
        <TooltipProvider>
          <SupplierSummary
            showCosts
            suppliers={[
              supplier({
                itemsConferred: 4,
                itemsOutOfSpec: 1,
                avgWeightDeviationPct: -3.46,
                avgAbsWeightDeviationPct: 5.2
              }),
              supplier({ supplierId: 's2', supplierName: 'Fornecedor B' })
            ]}
          />
        </TooltipProvider>
      </NextIntlClientProvider>
    )
    const headers = screen
      .getAllByRole('columnheader')
      .map((h) => h.textContent ?? '')
    expect(headers.join('|')).toMatch(/Itens conferidos/)
    expect(headers.join('|')).toMatch(/Itens fora do combinado/)
    expect(headers.join('|')).toMatch(/Desvio médio de peso/)
    const rowA = screen.getByText('Fornecedor A').closest('tr') as HTMLElement
    expect(rowA.textContent).toContain('−3,5%')
    // O desvio em módulo é uma coluna à parte (sem sinal): +5% e −5% não se anulam.
    expect(headers.join('|')).toMatch(/Desvio absoluto médio de peso/)
    expect(rowA.textContent).toContain('5,2%')
    const rowB = screen.getByText('Fornecedor B').closest('tr') as HTMLElement
    // Sem conferência não é desvio zero: mostra traço.
    expect(rowB.textContent).toContain('—')
    expect(rowB.textContent).not.toContain('0%')
  })
})
