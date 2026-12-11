import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { ResolveItemDialog } from '@/components/quality/resolve-item-dialog'
import pt from '@/messages/pt.json'
import type { QualityOccurrenceDto } from '@/api/model'

const occurrence = {
  id: 'o1',
  productId: 'p1',
  serialNumber: 'AN-001',
  modelName: 'Anel Solitário',
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  reason: 'TARNISH',
  reasonNote: null,
  origin: 'LATER',
  status: 'OPEN',
  outcome: null,
  rebathCost: 0,
  refundAmount: null,
  unitCost: 40,
  supplierCost: 0,
  openedAt: '2026-10-01T00:00:00.000Z',
  closedAt: null,
  daysAtSupplier: 12
} as QualityOccurrenceDto

function setup(
  onSubmit: (...args: never[]) => unknown = vi.fn(),
  onClose = vi.fn()
) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <ResolveItemDialog
        isOpen
        occurrence={occurrence}
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return onSubmit
}

describe('ResolveItemDialog', () => {
  it('reembolso sem valor não envia e mostra o erro', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(
      /Informe o valor reembolsado/
    )
  })

  it('reembolso maior que o custo da peça é recusado', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '41' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(
      /não pode ser maior que o custo/
    )
  })

  it('reembolso dentro do custo envia o valor', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '30,5' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).toHaveBeenCalledWith('o1', {
      outcome: 'REFUNDED',
      refundAmount: 30.5
    })
  })

  it('rebanho aceita custo opcional', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Rebanhada' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).toHaveBeenCalledWith('o1', { outcome: 'REBATHED' })
  })

  it('reembolso 0 é válido (não cai em "informe o valor") e negativo mostra o erro certo', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '-3' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(
      /não pode ser negativo/
    )
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '0' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).toHaveBeenCalledWith('o1', {
      outcome: 'REFUNDED',
      refundAmount: 0
    })
  })

  it('"0.500" é recusado por ter 3 casas, não lido como 500 reais', () => {
    const onSubmit = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '0.500' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/2 casas decimais/)
  })

  it('só fecha depois do sucesso: enquanto o envio não termina o diálogo segue aberto', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const onClose = vi.fn()
    setup(onSubmit, onClose)
    fireEvent.click(screen.getByRole('radio', { name: 'Rebanhada' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(onSubmit).toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('erro do servidor (409/422) mantém o diálogo aberto e o que foi digitado', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('409'))
    const onClose = vi.fn()
    setup(onSubmit, onClose)
    fireEvent.click(screen.getByRole('radio', { name: 'Reembolsada' }))
    fireEvent.change(screen.getByLabelText(/Valor reembolsado/), {
      target: { value: '30,5' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText(/Valor reembolsado/) as HTMLInputElement).value
    ).toBe('30,5')
    expect(screen.getByRole('radio', { name: 'Reembolsada' })).toBeTruthy()
  })
})
