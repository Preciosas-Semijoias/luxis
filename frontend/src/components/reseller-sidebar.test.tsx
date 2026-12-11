import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ResellerSidebar } from '@/components/reseller-sidebar'
import { SidebarProvider } from '@/components/ui/sidebar'

const { logoutMock, pushMock, toastSuccessMock } = vi.hoisted(() => ({
  logoutMock: vi.fn(),
  pushMock: vi.fn(),
  toastSuccessMock: vi.fn()
}))

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: () => ({
    logout: logoutMock
  })
}))

vi.mock('@/hooks/use-attention', () => ({
  useAttention: () => ({
    counts: { salesOverdue: 2, salesPending: 1 },
    ctx: { area: 'reseller' }
  })
}))

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/my-space',
  useRouter: () => ({
    push: pushMock
  })
}))

vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) => {
    const messages: Record<string, Record<string, string>> = {
      Common: {
        Dashboard: 'Dashboard',
        ResellerArea: 'Revenda',
        Settings: 'Configurações',
        Logout: 'Sair',
        LogoutSuccess: 'Logout realizado com sucesso'
      },
      Inventory: { title: 'Meu Estoque' },
      Customers: { title: 'Clientes' },
      Sales: { title: 'Minhas Vendas' },
      Returns: { title: 'Devoluções' },
      Transfers: { title: 'Trocas' },
      Shipments: { title: 'Romaneios' },
      MyOrders: { title: 'Meus pedidos' }
    }

    return messages[namespace]?.[key] ?? key
  }
}))

function renderSidebar() {
  return render(
    <SidebarProvider>
      <ResellerSidebar />
    </SidebarProvider>
  )
}

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccessMock
  }
}))

describe('ResellerSidebar', () => {
  beforeEach(() => {
    logoutMock.mockReset()
    pushMock.mockReset()
    toastSuccessMock.mockReset()

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
      }))
    })
  })

  it('realiza logout e redireciona para o login', () => {
    renderSidebar()

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))

    expect(logoutMock).toHaveBeenCalled()
    expect(toastSuccessMock).toHaveBeenCalledWith(
      'Logout realizado com sucesso'
    )
    expect(pushMock).toHaveBeenCalledWith('/login')
  })

  it('mostra os contadores de vendas, o mais urgente primeiro', () => {
    renderSidebar()
    const link = screen.getByRole('link', { name: /Minhas Vendas/ })
    const pills = link.querySelectorAll('[title]')
    expect([...pills].map((pill) => pill.getAttribute('title'))).toEqual([
      'salesOverdue',
      'salesToConfirm'
    ])
    expect(link).toHaveTextContent('2')
  })

  it('tem a entrada "Meus pedidos" apontando para a página de orders', () => {
    renderSidebar()
    const link = screen.getByRole('link', { name: 'Meus pedidos' })
    expect(link.getAttribute('href')).toBe('/my-space/orders')
  })

  it('redimensiona pelo teclado e volta ao padrão com duplo clique', () => {
    localStorage.clear()
    renderSidebar()
    const handle = screen.getByRole('separator', { name: 'label' })
    expect(handle).toHaveAttribute('aria-valuenow', '272')
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(handle).toHaveAttribute('aria-valuenow', '288')
    expect(localStorage.getItem('preciosas:sidebar-width')).toBe('288')
    fireEvent.keyDown(handle, { key: 'End' })
    expect(handle).toHaveAttribute('aria-valuenow', '400')
    fireEvent.doubleClick(handle)
    expect(handle).toHaveAttribute('aria-valuenow', '272')
    expect(localStorage.getItem('preciosas:sidebar-width')).toBeNull()
  })

  it('revendedora não vê o item de Qualidade', () => {
    renderSidebar()
    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
    expect(hrefs.some((href) => href?.includes('quality'))).toBe(false)
  })
})
