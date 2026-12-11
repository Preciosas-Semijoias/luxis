import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'

const { role, hooks } = vi.hoisted(() => ({
  role: { value: 'RESELLER' as string },
  hooks: {
    useQualityOccurrences: vi.fn(),
    useSupplierDispatches: vi.fn(),
    useSupplierQuality: vi.fn(),
    useSupplierDispatch: vi.fn()
  }
}))

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector?: (state: unknown) => unknown) => {
    const state = { user: { role: role.value } }
    return selector ? selector(state) : state
  }
}))
vi.mock('@/hooks/use-quality', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...hooks
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))
vi.mock('@/components/layout/page-shell', () => ({
  HeaderActions: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  )
}))

const tables = vi.hoisted(() => ({
  seen: [] as { table: string; showCosts: boolean }[]
}))
vi.mock('@/components/quality/occurrences-table', () => ({
  OccurrencesTable: ({ showCosts }: { showCosts: boolean }) => {
    tables.seen.push({ table: 'occurrences', showCosts })
    return null
  }
}))
vi.mock('@/components/quality/dispatches-table', () => ({
  DispatchesTable: ({ showCosts }: { showCosts: boolean }) => {
    tables.seen.push({ table: 'dispatches', showCosts })
    return null
  }
}))
vi.mock('@/components/quality/supplier-summary', () => ({
  SupplierSummary: ({ showCosts }: { showCosts: boolean }) => {
    tables.seen.push({ table: 'suppliers', showCosts })
    return null
  }
}))
vi.mock('@/hooks/use-suppliers', () => ({
  useGetSuppliers: () => ({ data: [] })
}))

import { QualityPage } from '@/components/quality/quality-page'

describe('QualityPage: acesso', () => {
  beforeEach(() => {
    for (const hook of Object.values(hooks)) hook.mockReset()
  })

  it('revendedora não vê a tela nem chama as APIs', () => {
    role.value = 'RESELLER'
    render(
      <NextIntlClientProvider locale="pt" messages={pt}>
        <QualityPage />
      </NextIntlClientProvider>
    )
    expect(screen.getByText(/não tem acesso/i)).toBeTruthy()
    for (const hook of Object.values(hooks)) {
      expect(hook).not.toHaveBeenCalled()
    }
  })

  it.each([
    ['ADMIN', true],
    ['ASSISTANT', true]
  ])(
    '%s vê o custo com o fornecedor: showCosts = %s',
    async (name, expected) => {
      role.value = name
      tables.seen.length = 0
      const query = {
        data: [],
        isLoading: false,
        isError: false,
        refetch: vi.fn()
      }
      hooks.useQualityOccurrences.mockReturnValue(query)
      hooks.useSupplierDispatches.mockReturnValue(query)
      hooks.useSupplierQuality.mockReturnValue(query)
      render(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="pt" messages={pt}>
            <QualityPage />
          </NextIntlClientProvider>
        </QueryClientProvider>
      )
      await waitFor(() => expect(tables.seen.length).toBeGreaterThan(0))
      expect(tables.seen.every((entry) => entry.showCosts === expected)).toBe(
        true
      )
    }
  )
})
