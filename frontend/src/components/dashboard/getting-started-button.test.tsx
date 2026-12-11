import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { GettingStartedButton } from './getting-started-button'

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    onClick,
    'aria-label': ariaLabel
  }: {
    href: string
    children: React.ReactNode
    onClick?: () => void
    'aria-label'?: string
  }) => (
    <a href={href} onClick={onClick} aria-label={ariaLabel}>
      {children}
    </a>
  )
}))

const ok = (data: unknown) => ({ data, isSuccess: true })
vi.mock('@/hooks/use-suppliers', () => ({
  useGetSuppliers: () => ok([{ id: 's1' }])
}))
vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => ok([{ id: 'm1' }])
}))
vi.mock('@/hooks/use-batches', () => ({ useBatchesSummary: () => ok([]) }))
vi.mock('@/hooks/use-users', () => ({
  useUsersPage: () => ok({ items: [], total: 0 })
}))
vi.mock('@/hooks/use-shipments', () => ({
  useShipmentsPage: () => ok({ items: [], total: 0 })
}))
vi.mock('@/hooks/use-sales', () => ({
  useSalesPage: () => ok({ items: [], total: 0 })
}))

async function renderButton() {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <GettingStartedButton />
    </NextIntlClientProvider>
  )
}

describe('primeiros passos no cabeçalho', () => {
  beforeEach(() => localStorage.clear())

  it('mostra o progresso e abre o checklist num popover', async () => {
    await renderButton()
    const trigger = await screen.findByRole('button', {
      name: 'Primeiros passos: 2 de 6 concluídos'
    })
    expect(trigger).toHaveTextContent('2/6')

    fireEvent.click(trigger)
    expect(
      await screen.findByRole('link', { name: 'Ir para Lotes' })
    ).toHaveAttribute('href', '/home/batches')
    expect(
      screen.queryByRole('link', { name: 'Ir para Fornecedores' })
    ).not.toBeInTheDocument()
  })

  it('some ao dispensar e lembra a escolha', async () => {
    await renderButton()
    fireEvent.click(
      await screen.findByRole('button', { name: /Primeiros passos/ })
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Dispensar os primeiros passos'
      })
    )
    expect(
      screen.queryByRole('button', { name: /Primeiros passos/ })
    ).not.toBeInTheDocument()
    expect(localStorage.getItem('preciosas-getting-started-dismissed')).toBe(
      'true'
    )
  })
})
