import { fireEvent, render, screen } from '@testing-library/react'
import { Gem, Wallet } from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { KpiList, KpiStat } from '@/components/kpi/kpi'
import { KpiStrip } from '@/components/kpi/kpi-strip'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))
vi.mock('@/components/layout/page-shell', () => ({
  HeaderActions: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('@/components/layout/header-menu', () => ({
  HeaderMenuItem: ({
    label,
    onSelect,
    closeOnSelect = true,
    trailing
  }: {
    label: string
    onSelect?: () => void
    closeOnSelect?: boolean
    trailing?: React.ReactNode
  }) => (
    <button
      aria-hidden="true"
      data-testid="menu-item"
      data-close={String(closeOnSelect)}
      onClick={onSelect}
    >
      {label}
      {trailing}
    </button>
  )
}))

function renderStrip() {
  return render(
    <TooltipProvider>
      <KpiStrip id="test">
        <KpiStat icon={Gem} hint="Peças" value="12" />
        <KpiStat
          icon={Wallet}
          hint="Parados"
          value="3"
          detailsLabel="Estoque parado"
          details={
            <KpiList
              icon={Wallet}
              title="Estoque parado"
              items={[
                { id: '1', label: 'Brinco Gota', value: '4 peças' },
                { id: '2', label: 'Colar Ponto', value: '2 peças' }
              ]}
            />
          }
        />
      </KpiStrip>
    </TooltipProvider>
  )
}

describe('KpiStrip', () => {
  beforeEach(() => window.localStorage.clear())

  it('oferece o toggle também como item do menu, sem fechar o drawer', () => {
    renderStrip()
    const item = screen.getByTestId('menu-item')
    expect(item.getAttribute('data-close')).toBe('false')
    expect(item.textContent).toContain('stripLabel')
    fireEvent.click(item)
    expect(window.localStorage.getItem('preciosas:kpis:collapsed:test')).toBe(
      '1'
    )
  })

  it('mostra os cards e recolhe lembrando a escolha da tela', () => {
    const { unmount } = renderStrip()
    expect(screen.getByText('12')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: 'hideStrip' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(toggle)
    expect(window.localStorage.getItem('preciosas:kpis:collapsed:test')).toBe(
      '1'
    )
    expect(
      screen
        .getByRole('button', { name: 'showStrip' })
        .getAttribute('aria-expanded')
    ).toBe('false')

    unmount()
    renderStrip()
    expect(screen.getByRole('button', { name: 'showStrip' })).toBeTruthy()
  })

  it('card com detalhes abre a lista ao tocar', () => {
    renderStrip()
    fireEvent.click(screen.getByRole('button', { name: 'Estoque parado' }))
    expect(screen.getByText('Brinco Gota')).toBeTruthy()
    expect(screen.getByText('4 peças')).toBeTruthy()
  })
})

describe('KpiList', () => {
  it('sem destino, "ver mais" expande a própria lista', () => {
    render(
      <TooltipProvider>
        <KpiList
          icon={Gem}
          title="Lista"
          limit={1}
          items={[
            { id: '1', label: 'Primeiro', value: '1' },
            { id: '2', label: 'Segundo', value: '2' }
          ]}
        />
      </TooltipProvider>
    )
    expect(screen.queryByText('Segundo')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /seeMore/ }))
    expect(screen.getByText('Segundo')).toBeTruthy()
    expect(screen.getByRole('button', { name: /seeLess/ })).toBeTruthy()
  })
})
