import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { actionLabel } from '@/lib/audit-labels'
import { loadMessages } from '@/lib/i18n/load-messages'
import { TooltipProvider } from '@/components/ui/tooltip'
import { HistoryTab, toAuditLogParams } from './history-tab'

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="/">{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/pt/home'
}))
const useAuditLog = vi.fn()
vi.mock('@/hooks/use-audit-log', () => ({
  useAuditLog: (...args: unknown[]) => useAuditLog(...args)
}))
vi.mock('@/hooks/use-users', () => ({
  useGetUsers: () => ({ data: [] })
}))

const entry = {
  id: 'g1',
  occurredAt: '2026-12-23T12:30:00.000Z',
  kind: 'CHANGE',
  action: 'PATCH /products/:id',
  route: 'PATCH /products/:id',
  actorType: 'USER',
  actorId: 'u1',
  actorName: 'Ana Lima',
  actorRole: 'ADMIN',
  ip: '203.0.113.9',
  count: null,
  changeCount: 1,
  changes: [
    {
      entity: 'products',
      entityId: 'p1',
      op: 'UPDATE',
      before: { sale_price: 30, status: 'IN_STOCK' },
      after: { sale_price: 45, status: 'IN_STOCK' }
    }
  ]
}

async function renderTab() {
  const messages = await loadMessages('pt')
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="pt" messages={messages as never}>
        <TooltipProvider>
          <HistoryTab />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const translator = async () => {
  const messages = (await loadMessages('pt')) as { History: never }
  const { createTranslator } = await import('next-intl')
  return createTranslator({
    locale: 'pt',
    messages: messages as never,
    namespace: 'History' as never
  }) as never
}

describe('aba Histórico', () => {
  beforeEach(() => {
    // O detalhe aberto fica na URL: cada teste começa sem ele.
    window.history.replaceState(null, '', '/pt/home/settings')
    window.localStorage?.clear()
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }) as never
    useAuditLog.mockReset()
    useAuditLog.mockReturnValue({
      data: { items: [entry], total: 1 },
      isLoading: false,
      isFetching: false
    })
  })

  it('lista quem, o que fez e de onde', async () => {
    await renderTab()
    expect(await screen.findByText('Ana Lima')).toBeInTheDocument()
    expect(screen.getByText('Alterou uma peça')).toBeInTheDocument()
    expect(screen.getByText('203.0.113.9')).toBeInTheDocument()
    // Sem busca de texto: a API não procura por palavras.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('abrir a linha mostra antes e depois só do que mudou', async () => {
    await renderTab()
    fireEvent.click(await screen.findByText('Alterou uma peça'))
    const change = await screen.findByRole('group', { name: /Peça/ })
    expect(within(change).getByText('sale_price')).toBeInTheDocument()
    expect(within(change).getByText('30')).toBeInTheDocument()
    expect(within(change).getByText('45')).toBeInTheDocument()
    expect(within(change).queryByText('status')).not.toBeInTheDocument()
  })

  it('a aba "Acessos" refaz a consulta no servidor', async () => {
    await renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Acessos' }))
    await waitFor(() =>
      expect(useAuditLog).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'ACCESS', page: 1 }),
        true
      )
    )
  })

  it('traduz página, pessoa, tipo e período (o dia final inteiro entra)', () => {
    const params = toAuditLogParams({
      pageIndex: 2,
      pageSize: 50,
      sorting: [],
      globalFilter: '',
      viewId: 'change',
      columnFilters: [
        { id: 'actorName', value: ['u1', 'u2'] },
        { id: 'records', value: ['products'] },
        { id: 'occurredAt', value: { from: '2026-12-01', to: '2026-12-23' } }
      ]
    })
    expect(params).toEqual({
      page: 3,
      limit: 50,
      kind: 'CHANGE',
      actorId: ['u1', 'u2'],
      entity: ['products'],
      from: new Date('2026-12-01T00:00:00').toISOString(),
      to: new Date('2026-12-23T23:59:59.999').toISOString()
    })
  })

  it.each([
    [
      { action: 'auth.login_failed', changes: [], count: 40 },
      'Senha errada ao entrar (40 vezes)'
    ],
    [{ action: 'PATCH /products/:id' }, 'Alterou uma peça'],
    [{ action: 'DELETE /batches/:id' }, 'Excluiu um lote'],
    [{ action: 'POST /coisa-nova' }, 'Alterou: Peça'],
    [
      { action: 'job:order-retention', actorType: 'SYSTEM' },
      'Rotina automática: Peça'
    ],
    [{ action: 'POST /coisa-nova', changes: [] }, 'POST /coisa-nova']
  ])('rótulo de %o', async (patch, label) => {
    const t = await translator()
    expect(actionLabel({ ...entry, count: null, ...patch } as never, t)).toBe(
      label
    )
  })
})
