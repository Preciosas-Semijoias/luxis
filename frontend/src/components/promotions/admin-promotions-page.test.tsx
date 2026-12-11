import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PromotionDto } from '@/api/model'
import { loadMessages } from '@/lib/i18n/load-messages'
import { promotionFixture } from './fixtures'
import { AdminPromotionsPage } from './admin-promotions-page'

const h = vi.hoisted(() => ({
  role: 'ADMIN' as string,
  actions: {
    create: vi.fn(),
    update: vi.fn(),
    end: vi.fn(),
    duplicate: vi.fn()
  }
}))

const campaignsH = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock(
  '@/components/form/form-date-time-picker',
  () => import('@/components/form/date-time-picker-test-double')
)

vi.mock('@/hooks/use-campaigns', () => ({
  useCampaignsPage: () => ({ data: { items: campaignsH.items } })
}))

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({ user: { role: h.role } })
}))
vi.mock('@/hooks/use-promotions', () => ({
  usePromotionActions: () => h.actions,
  promotionErrorMessage: (e: Error) => e.message
}))
vi.mock('@/components/layout/command-menu', () => ({
  useCreateIntent: vi.fn()
}))
vi.mock('@/components/layout/page-shell', () => ({
  HeaderActions: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  )
}))
vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => ({
    data: [
      {
        id: 'm1',
        name: { value: 'Brinco Lua' },
        categoryId: 'c1',
        suggestedPrice: { value: '240.00' },
        status: 'ACTIVE'
      }
    ],
    isLoading: false
  })
}))
vi.mock('@/hooks/use-categories', () => ({
  useGetCategories: () => ({ data: [], isLoading: false })
}))
vi.mock('@/components/cart-rules/cart-rules-tab', () => ({
  CartRulesTab: () => <div>regras-tab</div>
}))
// A tabela é testada à parte: aqui só dispara as ações da linha.
vi.mock('@/components/promotions/promotions-table', () => ({
  PromotionsTable: (props: {
    onEdit: (p: PromotionDto) => void
    onDuplicate: (id: string) => Promise<unknown>
  }) => (
    <div>
      <button type="button" onClick={() => props.onEdit(promotionFixture())}>
        editar-linha
      </button>
      <button type="button" onClick={() => props.onDuplicate('p1')}>
        duplicar-linha
      </button>
    </div>
  )
}))

const messages = await loadMessages('pt')
const renderPage = () =>
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <AdminPromotionsPage />
    </NextIntlClientProvider>
  )

describe('AdminPromotionsPage', () => {
  beforeEach(() => {
    h.role = 'ADMIN'
    for (const fn of Object.values(h.actions)) fn.mockReset()
  })

  it('quem não é administração vê o aviso e nada mais', () => {
    h.role = 'RESELLER'
    renderPage()
    expect(screen.getByText(/Só a administradora/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nova promoção/ })).toBeNull()
  })

  it('Duplicar abre o formulário preenchido e salva por criação (não por edição)', async () => {
    h.actions.duplicate.mockResolvedValue({
      name: 'Natal (cópia)',
      kind: 'FIXED_PRICE',
      startsAt: null,
      endsAt: null,
      targets: [
        {
          productModelId: 'm1',
          categoryId: null,
          value: '160.00',
          unitLimit: null
        }
      ]
    })
    h.actions.create.mockResolvedValue({})
    renderPage()
    fireEvent.click(screen.getByText('duplicar-linha'))
    const name = await screen.findByLabelText(/^Nome/)
    expect(name).toHaveValue('Natal (cópia)')
    fireEvent.change(screen.getByLabelText(/^Início/), {
      target: { value: '2099-01-10T09:00' }
    })
    fireEvent.change(screen.getByLabelText(/^Fim/), {
      target: { value: '2099-01-20T09:00' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar promoção' }))
    await waitFor(() => expect(h.actions.create).toHaveBeenCalled())
    expect(h.actions.update).not.toHaveBeenCalled()
    expect(h.actions.create.mock.calls[0][0].name).toBe('Natal (cópia)')
  })

  it('editar uma promoção iniciada chama update só com o permitido', async () => {
    h.actions.update.mockResolvedValue({})
    renderPage()
    fireEvent.click(screen.getByText('editar-linha'))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(h.actions.update).toHaveBeenCalled())
    const [id, dto] = h.actions.update.mock.calls[0]
    expect(id).toBe('p1')
    expect(dto.kind).toBeUndefined()
    expect(dto.startsAt).toBeUndefined()
    expect(dto.targets[0].id).toBe('t1')
  })

  it('tem duas abas: Preços por peça (padrão) e Regras e cupons', async () => {
    renderPage()
    const first = screen.getByRole('tab', { name: 'Preços por peça' })
    const second = screen.getByRole('tab', { name: 'Regras e cupons' })
    expect(first).toHaveAttribute('data-state', 'active')
    expect(screen.getByText('editar-linha')).toBeInTheDocument()
    fireEvent.mouseDown(second)
    fireEvent.click(second)
    expect(await screen.findByText('regras-tab')).toBeInTheDocument()
    expect(screen.queryByText('editar-linha')).toBeNull()
  })
})
