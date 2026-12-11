import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { TooltipProvider } from '@/components/ui/tooltip'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  SupplierDispatchDetailDto,
  SupplierDispatchDto
} from '@/api/model'
import pt from '@/messages/pt.json'

const h = vi.hoisted(() => ({
  detail: { current: undefined as unknown },
  send: vi.fn(),
  close: vi.fn(),
  cancel: vi.fn(),
  remove: vi.fn(),
  add: vi.fn(),
  resolve: vi.fn()
}))

vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }))
vi.mock('@/hooks/use-quality', () => ({
  useSupplierDispatch: () => ({ data: h.detail.current, isLoading: false }),
  useSendDispatch: () => ({ mutate: h.send }),
  useCloseDispatch: () => ({ mutate: h.close }),
  useCancelDispatch: () => ({ mutate: h.cancel }),
  useRemoveOccurrence: () => ({ mutate: h.remove }),
  useAddOccurrences: () => ({ mutate: h.add, isPending: false }),
  useResolveItem: () => ({ mutate: h.resolve, isPending: false }),
  useQualityOccurrences: () => ({ data: [] }),
  useBusyOccurrenceIds: () => ({ ids: new Set<string>(), isLoading: false })
}))

import { DispatchesTable } from '@/components/quality/dispatches-table'

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {}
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

const dispatchOf = (
  status: SupplierDispatchDto['status'],
  over: Partial<SupplierDispatchDto> = {}
): SupplierDispatchDto => ({
  id: 'd1',
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  status,
  notes: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  sentAt: status === 'OPEN' ? null : '2026-10-02T00:00:00.000Z',
  closedAt: null,
  itemCount: 2,
  returnedCount: 0,
  pendingCount: 2,
  ...over
})

const occ = (
  id: string,
  serial: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  productId: `p${id}`,
  serialNumber: serial,
  modelName: 'Anel',
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  reason: 'DAMAGE',
  reasonNote: null,
  origin: 'ARRIVAL',
  status: 'OPEN',
  outcome: null,
  rebathCost: 0,
  refundAmount: null,
  unitCost: 40,
  supplierCost: 0,
  openedAt: '2026-10-01T00:00:00.000Z',
  closedAt: null,
  daysAtSupplier: null,
  ...over
})

function detailOf(
  status: SupplierDispatchDto['status'],
  items: {
    id: string
    occurrence: ReturnType<typeof occ>
    returnedAt?: string
  }[]
) {
  return {
    ...dispatchOf(status),
    items: items.map((item) => ({
      sentAt: status === 'OPEN' ? null : '2026-10-02T00:00:00.000Z',
      returnedAt: null,
      ...item
    }))
  } as unknown as SupplierDispatchDetailDto
}

function renderTable(dispatches: SupplierDispatchDto[], showCosts = true) {
  return render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <TooltipProvider>
        <DispatchesTable dispatches={dispatches} showCosts={showCosts} />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
}

const openPanel = () =>
  fireEvent.click(
    screen.getAllByText('Fornecedor A')[0].closest('tr') as HTMLElement
  )

describe('DispatchesTable: painel da remessa', () => {
  beforeEach(() => {
    // O DataTable guarda a linha aberta na URL (?id=): limpa entre os testes.
    window.history.replaceState({}, '', '/')
    for (const fn of [h.send, h.close, h.cancel, h.remove, h.add, h.resolve]) {
      fn.mockReset()
    }
  })

  it('remessa em montagem: tira peça, envia e cancela com confirmação', () => {
    h.detail.current = detailOf('OPEN', [
      { id: 'i1', occurrence: occ('o1', 'S-1') },
      { id: 'i2', occurrence: occ('o2', 'S-2') }
    ])
    renderTable([dispatchOf('OPEN')])
    openPanel()

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Tirar da remessa' })[0]
    )
    expect(h.remove).toHaveBeenCalledWith({ id: 'd1', occurrenceId: 'o1' })

    fireEvent.click(screen.getByRole('button', { name: /Marcar como enviada/ }))
    expect(h.send).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }))
    expect(h.send).toHaveBeenCalledWith({ id: 'd1' })

    fireEvent.click(screen.getByRole('button', { name: /Cancelar remessa/ }))
    expect(h.cancel).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Confirmar'
      })
    )
    expect(h.cancel).toHaveBeenCalledWith({ id: 'd1' }, expect.anything())
  })

  it('remessa em montagem vazia não permite enviar', () => {
    h.detail.current = {
      ...detailOf('OPEN', []),
      itemCount: 0,
      pendingCount: 0
    }
    renderTable([dispatchOf('OPEN', { itemCount: 0, pendingCount: 0 })])
    openPanel()
    expect(screen.getByText('Nenhuma peça nesta remessa.')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /Marcar como enviada/ })
    ).toBeDisabled()
  })

  it('remessa enviada: confere peça pendente, mostra desfecho/custo e encerra com confirmação', () => {
    h.detail.current = detailOf('SENT', [
      { id: 'i1', occurrence: occ('o1', 'S-1', { daysAtSupplier: 31 }) },
      {
        id: 'i2',
        returnedAt: '2026-10-10T00:00:00.000Z',
        occurrence: occ('o2', 'S-2', {
          status: 'CLOSED',
          outcome: 'REBATHED',
          supplierCost: 7.5,
          daysAtSupplier: 8
        })
      }
    ])
    renderTable([dispatchOf('SENT', { returnedCount: 1, pendingCount: 1 })])
    openPanel()

    expect(screen.getByText('Atrasada')).toBeTruthy()
    expect(screen.getByText('Rebanhada')).toBeTruthy()
    expect(screen.getByText(/47,50/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Conferir' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /Encerrar remessa/ }))
    expect(h.close).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Confirmar'
      })
    )
    expect(h.close).toHaveBeenCalledWith({ id: 'd1' })
  })

  it('sem permissão de custo o painel não mostra valores em reais', () => {
    h.detail.current = detailOf('SENT', [
      {
        id: 'i2',
        returnedAt: '2026-10-10T00:00:00.000Z',
        occurrence: occ('o2', 'S-2', {
          status: 'CLOSED',
          outcome: 'REBATHED',
          supplierCost: 7.5
        })
      }
    ])
    renderTable([dispatchOf('SENT')], false)
    openPanel()
    expect(screen.getByText('Rebanhada')).toBeTruthy()
    expect(screen.queryByText(/R\$/)).toBeNull()
  })
})
