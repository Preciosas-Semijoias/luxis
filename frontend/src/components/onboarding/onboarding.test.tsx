import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HelpPage } from '@/components/help/help-page'
import { SidebarProvider } from '@/components/ui/sidebar'
import { loadMessages } from '@/lib/i18n/load-messages'
import { useAuthStore } from '@/stores/use-auth-store'
import { OnboardingModal } from './onboarding-modal'
import { OnboardingProvider, useOnboarding } from './onboarding-provider'

const push = vi.fn()

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/my-space',
  useRouter: () => ({ push, replace: vi.fn() })
}))

beforeAll(() => {
  // jsdom não tem matchMedia (usado pela sidebar e pelo reduced-motion).
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn()
  }))
})

async function renderWithIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <OnboardingProvider>
        <SidebarProvider>{ui}</SidebarProvider>
      </OnboardingProvider>
    </NextIntlClientProvider>
  )
}

function loginAs(role: 'ADMIN' | 'ASSISTANT' | 'RESELLER') {
  useAuthStore.setState({
    user: { id: 'u1', role, status: 'ACTIVE' } as never,
    isAuthenticated: true,
    hydrated: true
  })
}

const KEY = 'preciosas-onboarding-complete:RESELLER'

describe('tour de primeiro acesso', () => {
  beforeEach(() => {
    localStorage.clear()
    push.mockClear()
  })

  it('abre com boas-vindas num dialog acessível', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)

    const dialog = await screen.findByRole('dialog', {
      name: 'Bem-vinda à Preciosas Semijoias'
    })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription(/receber peças/)
    expect(screen.getByRole('button', { name: /Começar o tour/ })).toHaveFocus()
  })

  it('Próximo e Voltar navegam; o progresso acompanha', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)

    fireEvent.click(
      await screen.findByRole('button', { name: /Começar o tour/ })
    )
    expect(
      await screen.findByRole('dialog', { name: 'Seu painel' })
    ).toBeInTheDocument()
    expect(screen.getByText('2 de 9')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Seu estoque' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Seu painel' })
    ).toBeInTheDocument()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('setas do teclado navegam e Esc pula (marcando como visto)', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)
    await screen.findByRole('dialog', {
      name: 'Bem-vinda à Preciosas Semijoias'
    })

    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(
      await screen.findByRole('dialog', { name: 'Seu painel' })
    ).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(
      await screen.findByRole('dialog', {
        name: 'Bem-vinda à Preciosas Semijoias'
      })
    ).toBeInTheDocument()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem(KEY)).toBe('true')
  })

  it('Pular conclui; clique no fundo não fecha', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)
    fireEvent.click(
      await screen.findByRole('button', { name: /Começar o tour/ })
    )

    const root = document.querySelector('[data-tour-root]')
    fireEvent.click(root?.firstElementChild as Element)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: /Pular/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem(KEY)).toBe('true')
  })

  it('encerramento: CTA leva à primeira ação e conclui', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)
    await screen.findByRole('dialog')
    for (let i = 0; i < 8; i++) {
      fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    }
    expect(
      await screen.findByRole('dialog', { name: 'Tudo pronto!' })
    ).toBeInTheDocument()
    // Seta para a direita no último passo não conclui por acidente.
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.click(
      await screen.findByRole('button', { name: /Registrar venda/ })
    )
    expect(push).toHaveBeenCalledWith('/my-space/sales/create')
    expect(localStorage.getItem(KEY)).toBe('true')
  })

  it('Tab fica preso dentro do cartão', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)
    const start = await screen.findByRole('button', { name: /Começar o tour/ })
    const later = screen.getByRole('button', { name: 'Agora não' })
    expect(start).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    expect(later).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    expect(start).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Tab', shiftKey: true })
    expect(later).toHaveFocus()
  })

  it('alvo inexistente vira passo centrado sem quebrar', async () => {
    loginAs('ADMIN')
    await renderWithIntl(<OnboardingModal />)
    fireEvent.click(
      await screen.findByRole('button', { name: /Começar o tour/ })
    )
    const dialog = await screen.findByRole('dialog', { name: 'Seu painel' })
    // Procurando o alvo: o cartão espera escondido…
    expect(dialog).toHaveClass('opacity-0')
    // …e, sem alvo na tela, aparece centrado.
    await waitFor(() => expect(dialog).toHaveClass('opacity-100'), {
      timeout: 2500
    })
    // 18 passos do ADMIN (2 do Catálogo, Promoções, Qualidade, Combinado e conferência, Pedidos, Clientes e Configurações do site), menos o sino (opcional e ausente na tela)
    expect(screen.getByText('2 de 18')).toBeInTheDocument()
  })

  it('usa uma chave de conclusão por perfil', async () => {
    localStorage.setItem('preciosas-onboarding-complete:ADMIN', 'true')
    loginAs('RESELLER')
    await renderWithIntl(<OnboardingModal />)
    expect(
      await screen.findByRole('dialog', {
        name: 'Bem-vinda à Preciosas Semijoias'
      })
    ).toBeInTheDocument()
  })

  it('perfil que já concluiu não vê o tour, mas pode reabrir', async () => {
    localStorage.setItem(KEY, 'true')
    loginAs('RESELLER')
    function Restart() {
      const { startOnboarding } = useOnboarding()
      return (
        <button type="button" onClick={startOnboarding}>
          reabrir
        </button>
      )
    }
    await renderWithIntl(
      <>
        <Restart />
        <OnboardingModal />
      </>
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'reabrir' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('suporte vê o tour do suporte', async () => {
    loginAs('ASSISTANT')
    await renderWithIntl(<OnboardingModal />)
    expect(
      await screen.findByRole('dialog', { name: 'Bem-vinda ao suporte' })
    ).toBeInTheDocument()
    expect(screen.getByText('Suporte')).toBeInTheDocument()
  })
})

describe('página de ajuda', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('mostra as seções da revendedora e filtra pela busca', async () => {
    loginAs('RESELLER')
    await renderWithIntl(<HelpPage area="reseller" />)

    expect(
      screen.getByRole('heading', { name: 'Como funciona' })
    ).toBeInTheDocument()
    expect(screen.getByText('Registrar uma venda')).toBeInTheDocument()
    expect(
      screen.getByText('Registrei a venda, mas a peça continua no meu estoque')
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Buscar na ajuda'), {
      target: { value: 'parcela' }
    })
    expect(screen.getByText('Marcar uma parcela como paga')).toBeInTheDocument()
    expect(screen.queryByText('Cadastrar uma cliente')).not.toBeInTheDocument()
  })
})
