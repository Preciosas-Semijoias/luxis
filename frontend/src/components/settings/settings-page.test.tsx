import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { useAuthStore } from '@/stores/use-auth-store'
import { parseSettingsSection, SettingsPage } from './settings-page'

let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useSearchParams: () => search
}))
vi.mock('@/components/settings/profile-form', () => ({
  ProfileForm: () => <input aria-label="Nome" />
}))
vi.mock('@/components/settings/security-form', () => ({
  SecurityForm: () => <p>Formulário de senha</p>
}))
vi.mock('@/components/settings/appearance-form', () => ({
  AppearanceForm: () => <p>Formulário de tema</p>
}))
vi.mock('@/components/settings/orders-opt-in-card', () => ({
  OrdersOptInCard: () => <p>Contatos do site</p>
}))
vi.mock('@/components/settings/history-tab', () => ({
  HistoryTab: () => <p>Tabela do histórico</p>
}))
vi.mock('@/components/onboarding/onboarding-settings', () => ({
  OnboardingSettings: () => <p>Rever o tour</p>
}))

async function renderPage() {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <SettingsPage />
    </NextIntlClientProvider>
  )
}

// Radix Tabs ativa a aba no mousedown (botão principal), não no click
const pick = (tab: HTMLElement) => {
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false })
}

const visiblePanels = () =>
  screen
    .getAllByRole('tabpanel', { hidden: true })
    .filter((panel) => !panel.hidden)

describe('configurações em abas', () => {
  const scrollIntoView = vi.fn()
  let replaceState: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    search = new URLSearchParams()
    window.history.replaceState(null, '', '/pt/home/settings')
    Element.prototype.scrollIntoView = scrollIntoView
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }) as never
    replaceState = vi.spyOn(window.history, 'replaceState')
  })

  afterEach(() => {
    replaceState.mockRestore()
    scrollIntoView.mockReset()
  })

  it('mostra só o painel da aba escolhida, sem rolar a página', async () => {
    await renderPage()
    const tablist = screen.getByRole('tablist', {
      name: 'Seções das configurações'
    })
    expect(tablist).toHaveAttribute('aria-orientation', 'vertical')
    expect(screen.getByRole('tab', { name: 'Perfil' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(visiblePanels()).toHaveLength(1)
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Perfil')

    pick(screen.getByRole('tab', { name: 'Segurança' }))

    expect(screen.getByRole('tab', { name: 'Segurança' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    const panel = screen.getByRole('tabpanel')
    expect(panel).toHaveAccessibleName('Segurança')
    expect(panel).toHaveTextContent('Formulário de senha')
    expect(visiblePanels()).toHaveLength(1)
    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?tab=security')
  })

  it('mantém os outros formulários montados para não perder o que foi digitado', async () => {
    await renderPage()
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Marina' }
    })
    pick(screen.getByRole('tab', { name: 'Aparência' }))
    pick(screen.getByRole('tab', { name: 'Perfil' }))
    expect(screen.getByLabelText('Nome')).toHaveValue('Marina')
    // Perfil é a aba padrão: a URL volta a ficar limpa
    expect(window.location.search).toBe('')
  })

  it('abre a aba que vem na URL', async () => {
    search = new URLSearchParams('tab=appearance')
    await renderPage()
    expect(screen.getByRole('tab', { name: 'Aparência' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Formulário de tema')
  })

  it('navega pelas abas com as setas', async () => {
    await renderPage()
    const profile = screen.getByRole('tab', { name: 'Perfil' })
    act(() => profile.focus())
    fireEvent.keyDown(profile, { key: 'ArrowDown' })
    // O Radix move o foco num setTimeout
    const security = screen.getByRole('tab', { name: 'Segurança' })
    await waitFor(() => expect(security).toHaveFocus())
    expect(security).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(security, { key: 'End' })
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Tour' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    )
  })

  it.each([
    ['ADMIN', true],
    ['ASSISTANT', false],
    ['RESELLER', false]
  ])('a aba Histórico para %s: %s', async (role, visible) => {
    useAuthStore.setState({ user: { role } as never })
    search = new URLSearchParams('tab=history')
    await renderPage()
    expect(!!screen.queryByRole('tab', { name: 'Histórico' })).toBe(visible)
    expect(!!screen.queryByText('Tabela do histórico')).toBe(visible)
    useAuthStore.setState({ user: null })
  })

  it('aceita só seções conhecidas na URL', () => {
    expect(parseSettingsSection('tour')).toBe('tour')
    expect(parseSettingsSection('qualquer')).toBe('profile')
    expect(parseSettingsSection(null)).toBe('profile')
  })
})
