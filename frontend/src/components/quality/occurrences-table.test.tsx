import {
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { TooltipProvider } from '@/components/ui/tooltip'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { OccurrencesTable } from '@/components/quality/occurrences-table'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'
import type { QualityOccurrenceDto } from '@/api/model'

// O DataTable real é renderizado; só o que depende do Next/navegador é simulado.
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: () => undefined,
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))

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

const base = {
  productId: 'p',
  modelName: 'Anel',
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  reason: 'DAMAGE',
  reasonNote: null,
  origin: 'ARRIVAL',
  outcome: null,
  rebathCost: 0,
  refundAmount: null,
  unitCost: 40,
  supplierCost: 0,
  openedAt: '2026-10-01T00:00:00.000Z',
  closedAt: null
}
const rows = [
  {
    ...base,
    id: '1',
    serialNumber: 'S-31',
    status: 'OPEN',
    daysAtSupplier: 31
  },
  {
    ...base,
    id: '2',
    serialNumber: 'S-30',
    status: 'OPEN',
    daysAtSupplier: 30
  },
  { ...base, id: '3', serialNumber: 'S-1', status: 'OPEN', daysAtSupplier: 1 },
  {
    ...base,
    id: '4',
    serialNumber: 'S-NEW',
    status: 'OPEN',
    daysAtSupplier: null
  },
  {
    ...base,
    id: '5',
    serialNumber: 'S-OLD',
    status: 'CLOSED',
    outcome: 'REBATHED',
    supplierCost: 7.5,
    daysAtSupplier: 45
  },
  {
    ...base,
    id: '6',
    serialNumber: 'S-OOS',
    status: 'OPEN',
    reason: 'OUT_OF_SPEC',
    daysAtSupplier: null
  }
] as QualityOccurrenceDto[]

function renderTable(
  showCosts: boolean,
  locale: 'pt' | 'en' = 'pt',
  handlers: {
    onCancel?: (occ: QualityOccurrenceDto) => void
    onDiscard?: (occ: QualityOccurrenceDto) => void
  } = {}
) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'pt' ? pt : en}
    >
      <TooltipProvider>
        <OccurrencesTable
          occurrences={rows}
          showCosts={showCosts}
          {...handlers}
        />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
}

const rowOf = (serial: string) =>
  screen.getByText(serial).closest('tr') as HTMLElement

describe('OccurrencesTable', () => {
  beforeEach(() => {
    // O DataTable guarda a linha aberta na URL (?id=): limpa entre os testes.
    window.history.replaceState({}, '', '/')
  })

  it('mostra os dias e o selo Atrasada só acima de 30 dias (pendentes)', () => {
    renderTable(true)
    // A aba padrão mostra só as abertas; as encerradas ficam em "Todas".
    expect(screen.queryByText('S-OLD')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Todas/ }))
    expect(within(rowOf('S-31')).getByText('31 dias')).toBeTruthy()
    expect(within(rowOf('S-31')).getByText('Atrasada')).toBeTruthy()
    expect(within(rowOf('S-30')).getByText('30 dias')).toBeTruthy()
    expect(within(rowOf('S-30')).queryByText('Atrasada')).toBeNull()
    expect(within(rowOf('S-1')).getByText('1 dia')).toBeTruthy()
    // Fechada não é pendência: sem selo mesmo com 45 dias.
    expect(within(rowOf('S-OLD')).queryByText('Atrasada')).toBeNull()
    // Ainda não enviada: sem contagem de dias.
    expect(within(rowOf('S-NEW')).getByText('Não enviada')).toBeTruthy()
  })

  it('custos aparecem só com permissão', () => {
    renderTable(true)
    expect(screen.getByRole('columnheader', { name: /Custo/ })).toBeTruthy()
    cleanupAndRender()
  })

  it('painel da peça ainda não enviada oferece devolver ao estoque e descartar', () => {
    const onCancel = vi.fn()
    const onDiscard = vi.fn()
    renderTable(true, 'pt', { onCancel, onDiscard })
    fireEvent.click(rowOf('S-NEW'))
    fireEvent.click(screen.getByRole('button', { name: /Devolver ao estoque/ }))
    expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: '4' }))
    fireEvent.click(
      screen.getByRole('button', { name: /Descartar como perda/ })
    )
    expect(onDiscard).toHaveBeenCalledWith(expect.objectContaining({ id: '4' }))
  })

  it('peça já enviada ao fornecedor não oferece essas ações', () => {
    renderTable(true, 'pt', { onCancel: vi.fn(), onDiscard: vi.fn() })
    fireEvent.click(rowOf('S-31'))
    expect(
      screen.queryByRole('button', { name: /Devolver ao estoque/ })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Descartar como perda/ })
    ).toBeNull()
  })

  it('motivo "fora do combinado" aparece traduzido (pt e en), sem chave crua', () => {
    renderTable(false)
    expect(within(rowOf('S-OOS')).getByText('Fora do combinado')).toBeTruthy()
    expect(
      within(rowOf('S-OOS')).queryByText(/OUT_OF_SPEC|reasons\./)
    ).toBeNull()
    cleanup()
    window.history.replaceState({}, '', '/')
    renderTable(false, 'en')
    expect(within(rowOf('S-OOS')).getByText('Out of spec')).toBeTruthy()
  })

  it('traduz o selo em inglês', () => {
    renderTable(false, 'en')
    expect(within(rowOf('S-31')).getByText('Overdue')).toBeTruthy()
    expect(within(rowOf('S-31')).getByText('31 days')).toBeTruthy()
  })
})

function cleanupAndRender() {
  document.body.innerHTML = ''
  renderTable(false)
  expect(screen.queryByRole('columnheader', { name: /Custo/ })).toBeNull()
  expect(screen.queryByText(/R\$/)).toBeNull()
}
