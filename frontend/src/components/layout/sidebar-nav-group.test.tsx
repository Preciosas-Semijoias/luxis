import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SidebarProvider } from '@/components/ui/sidebar'
import { useSidebarGroups } from '@/stores/use-sidebar-groups'
import { SidebarNavGroup, type SidebarNavItem } from './sidebar-nav-group'

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    onClick
  }: {
    href: string
    children: React.ReactNode
    onClick?: () => void
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  )
}))
vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string, v?: { count?: number }) =>
    v?.count !== undefined ? `${key}:${v.count}` : key
}))

const Icon = () => <svg aria-hidden />

const item = (
  title: string,
  over: Partial<SidebarNavItem> = {}
): SidebarNavItem => ({
  title,
  url: `/x/${title}`,
  icon: Icon,
  isActive: false,
  ...over
})

function setup(
  items: SidebarNavItem[],
  props: Partial<React.ComponentProps<typeof SidebarNavGroup>> = {}
) {
  return render(
    <SidebarProvider>
      <SidebarNavGroup
        id="admin:stock"
        label="Estoque"
        items={items}
        onNavigate={vi.fn()}
        {...props}
      />
    </SidebarProvider>
  )
}

beforeEach(() => {
  useSidebarGroups.setState({ closed: {}, forceOpen: false })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  })
})

describe('SidebarNavGroup', () => {
  it('abre por padrão: o rótulo é um botão expandido e os itens aparecem', () => {
    setup([item('Lotes'), item('Peças')])
    const trigger = screen.getByRole('button', { name: /Estoque/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Lotes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Peças' })).toBeInTheDocument()
  })

  it('clicar no rótulo recolhe e expande, e a escolha fica guardada', () => {
    setup([item('Lotes')])
    const trigger = screen.getByRole('button', { name: /Estoque/ })
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'Lotes' })).toBeNull()
    expect(useSidebarGroups.getState().closed['admin:stock']).toBe(true)
    fireEvent.click(trigger)
    expect(screen.getByRole('link', { name: 'Lotes' })).toBeInTheDocument()
    expect(useSidebarGroups.getState().closed['admin:stock']).toBeUndefined()
  })

  it('grupo guardado como recolhido abre fechado', () => {
    useSidebarGroups.setState({ closed: { 'admin:stock': true } })
    setup([item('Lotes')])
    expect(screen.queryByRole('link', { name: 'Lotes' })).toBeNull()
  })

  it('recolhido, resume as pendências dos itens em um contador', () => {
    useSidebarGroups.setState({ closed: { 'admin:stock': true } })
    setup([
      item('Lotes', {
        signals: [{ key: 'shipmentsPending', tone: 'action', value: 2 }]
      }),
      item('Peças', {
        signals: [{ key: 'salesOverdue', tone: 'urgent', value: 3 }]
      })
    ])
    const trigger = screen.getByRole('button', { name: /Estoque/ })
    expect(within(trigger).getByText('5')).toBeInTheDocument()
  })

  it('aberto, não mostra o resumo (os contadores ficam nos itens)', () => {
    setup([
      item('Lotes', {
        signals: [{ key: 'shipmentsPending', tone: 'action', value: 2 }]
      })
    ])
    const trigger = screen.getByRole('button', { name: /Estoque/ })
    expect(within(trigger).queryByText('2')).toBeNull()
  })

  it('abre sozinho quando a tela atual é de um item do grupo recolhido', () => {
    useSidebarGroups.setState({ closed: { 'admin:stock': true } })
    setup([item('Lotes', { isActive: true })])
    expect(screen.getByRole('link', { name: 'Lotes' })).toBeInTheDocument()
    expect(useSidebarGroups.getState().closed['admin:stock']).toBeUndefined()
  })

  it('o tour força a abertura sem apagar a escolha da usuária', () => {
    useSidebarGroups.setState({ closed: { 'admin:stock': true } })
    setup([item('Lotes')])
    expect(screen.queryByRole('link', { name: 'Lotes' })).toBeNull()
    act(() => useSidebarGroups.getState().setForceOpen(true))
    expect(screen.getByRole('link', { name: 'Lotes' })).toBeInTheDocument()
    act(() => useSidebarGroups.getState().setForceOpen(false))
    expect(screen.queryByRole('link', { name: 'Lotes' })).toBeNull()
    expect(useSidebarGroups.getState().closed['admin:stock']).toBe(true)
  })

  it('sem rótulo mostra só os itens, sem botão de recolher', () => {
    setup([item('Painel')], { label: undefined })
    expect(screen.getByRole('link', { name: 'Painel' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('clicar num item avisa a navegação (fecha o menu no celular)', () => {
    const onNavigate = vi.fn()
    setup([item('Lotes')], { onNavigate })
    fireEvent.click(screen.getByRole('link', { name: 'Lotes' }))
    expect(onNavigate).toHaveBeenCalled()
  })
})
