import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OrderKpiSummaryDto, OrdersByResellerDto } from '@/api/model'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OrderKpiView, OrdersByResellerList } from './order-kpis'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key
}))
vi.mock('@/components/layout/page-shell', () => ({
  HeaderActions: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('@/components/layout/header-menu', () => ({
  HeaderMenuItem: () => null
}))

const summary: OrderKpiSummaryDto = {
  totalOrders: 40,
  soldOrders: 5,
  conversionPercent: 12.5,
  avgFirstContactSeconds: 5400,
  adminOrders: 8,
  adminPercent: 20
}

const rows: OrdersByResellerDto[] = [
  {
    resellerId: 'r1',
    resellerName: 'Maria Silva',
    receivedOrders: 10,
    soldOrders: 2,
    conversionPercent: 20,
    avgFirstContactSeconds: 1800
  },
  {
    resellerId: 'r2',
    resellerName: 'Ana Lima',
    receivedOrders: 3,
    soldOrders: 0,
    conversionPercent: 0,
    avgFirstContactSeconds: null
  }
]

describe('KPIs de orders', () => {
  it('mostra total, conversão, tempo até o contato e % administração', () => {
    render(
      <TooltipProvider>
        <OrderKpiView summary={summary} byReseller={rows} isLoading={false} />
      </TooltipProvider>
    )
    expect(screen.getByText('40')).toBeTruthy()
    expect(screen.getByText('12,5%')).toBeTruthy()
    expect(screen.getByText('1 h 30 min')).toBeTruthy()
    expect(screen.getByText('20%')).toBeTruthy()
  })

  it('sem contato registrado mostra traço no tempo', () => {
    render(
      <TooltipProvider>
        <OrderKpiView
          summary={{ ...summary, avgFirstContactSeconds: null }}
          byReseller={[]}
          isLoading={false}
        />
      </TooltipProvider>
    )
    expect(screen.getByText('—')).toBeTruthy()
  })
})

describe('orders por revendedora', () => {
  it('lista recebidos, conversão e tempo de cada revendedora', () => {
    render(<OrdersByResellerList rows={rows} />)
    expect(screen.getByText('Maria Silva')).toBeTruthy()
    expect(screen.getByText('Ana Lima')).toBeTruthy()
    expect(screen.getByText('20%')).toBeTruthy()
    expect(screen.getByText('30 min')).toBeTruthy()
    // Sem contato: traço.
    expect(screen.getByText('—')).toBeTruthy()
  })

  it('estado vazio', () => {
    render(<OrdersByResellerList rows={[]} />)
    expect(screen.getByText('byResellerEmpty')).toBeTruthy()
  })
})
