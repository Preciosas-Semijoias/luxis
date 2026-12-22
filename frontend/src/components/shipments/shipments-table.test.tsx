import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import pt from '@/messages/pt.json'
import { ShipmentsTable } from './shipments-table'

const h = vi.hoisted(() => ({ download: vi.fn(), items: [] as unknown[] }))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))
vi.mock('@/hooks/use-server-page', () => ({
  useServerPage: () => ({ items: h.items, server: undefined, isLoading: false })
}))
vi.mock('@/hooks/use-shipments', () => ({ useShipmentsPage: vi.fn() }))
vi.mock('@/hooks/use-users', () => ({
  useResellerFilter: () => ({ options: [], onSearch: vi.fn() })
}))
vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => ({
    data: [{ id: 'm1', photoUrl: { value: 'https://x.test/lua.jpg' } }]
  })
}))
vi.mock('./use-shipment-pdf', () => ({
  useShipmentPdf: () => ({ download: h.download, downloadingId: null })
}))

const product = (id: string, modelId: string, name: string) => ({
  id,
  modelId,
  modelName: { value: name },
  serialNumber: { value: `1226A-ANEI-LUA-00${id}` },
  salePrice: { value: '10.00' }
})
const shipment = {
  id: 'b06d45ba-1111',
  resellerId: 'r1',
  resellerName: 'Marina Couto',
  status: 'APPROVED',
  createdAt: '2026-11-21T12:00:00.000Z',
  products: [
    product('1', 'm1', 'Anel Lua'),
    product('2', 'm2', 'Brinco Gota'),
    product('3', 'm3', 'Colar Sol')
  ]
}

const setup = (isReseller: boolean) =>
  render(
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <TooltipProvider>
        <ShipmentsTable isReseller={isReseller} />
      </TooltipProvider>
    </NextIntlClientProvider>
  )

describe('ShipmentsTable', () => {
  beforeAll(() => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as unknown as typeof window.matchMedia
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })
  beforeEach(() => {
    cleanup()
    localStorage.clear()
    window.history.replaceState({}, '', '/')
    window.innerWidth = 1280
    h.items = [shipment]
    h.download.mockReset()
  })

  it('a revendedora vê o que veio, nunca o próprio nome', () => {
    setup(true)
    expect(screen.getByText('Anel Lua e mais 2 modelos')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Anel Lua e mais 2 modelos'))
    expect(screen.getByText('ANEI-LUA-001')).toBeInTheDocument()
    expect(screen.getByText(/a caminho/)).toBeInTheDocument()
    expect(screen.queryByText('Marina Couto')).toBeNull()
    expect(screen.queryByText('Revendedora')).toBeNull()
  })

  it('no celular o cartão também destaca as peças', () => {
    window.innerWidth = 390
    setup(true)
    expect(screen.getByText('Anel Lua e mais 2 modelos')).toBeInTheDocument()
    expect(screen.queryByText('Marina Couto')).toBeNull()
  })

  it('a administradora continua vendo de quem é', () => {
    setup(false)
    expect(screen.getByText('Marina Couto')).toBeInTheDocument()
  })

  it.each([true, false])('baixa o PDF pelo detalhe (revendedora: %s)', (r) => {
    setup(r)
    fireEvent.click(screen.getByText('21/11/2026'))
    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }))
    expect(h.download).toHaveBeenCalledWith(
      expect.objectContaining({ id: shipment.id })
    )
  })
})
