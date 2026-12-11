import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { OutOfSpecDialog } from '@/components/specs/out-of-spec-dialog'
import pt from '@/messages/pt.json'

const target = { modelName: 'Anel Solitário' }

function setup(onSubmit: (...args: never[]) => unknown, onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <OutOfSpecDialog
        target={target}
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return { onClose }
}
const open = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Abrir ocorrências' }))

const result = {
  opened: [{ id: 'o1' }, { id: 'o2' }],
  skipped: [
    { productId: 'p3', serialNumber: 'AN-003', reason: 'IN_PENDING_SALE' },
    { productId: 'p4', serialNumber: 'AN-004', reason: 'NOT_IN_STOCK' },
    { productId: 'p5', serialNumber: 'AN-005', reason: 'IN_PENDING_SHIPMENT' },
    { productId: 'p6', serialNumber: 'AN-006', reason: 'ALREADY_OPEN' },
    { productId: 'p7', serialNumber: 'AN-007', reason: 'NO_SUPPLIER' }
  ]
}

describe('OutOfSpecDialog', () => {
  it('lista as peças que falharam por erro inesperado, sem esconder as abertas', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      opened: [{ id: 'o1' }],
      skipped: [],
      failed: [
        { productId: 'p9', serialNumber: 'AN-009', message: 'Erro inesperado.' }
      ]
    })
    setup(onSubmit)
    open()
    await waitFor(() => expect(screen.getByText('1 peça aberta')).toBeTruthy())
    expect(screen.getByText('1 peça falhou')).toBeTruthy()
    expect(screen.getByText('AN-009')).toBeTruthy()
    expect(screen.getByText('Erro inesperado.')).toBeTruthy()
  })

  it('a descrição não trata o total do item como estoque', () => {
    setup(vi.fn())
    expect(
      screen.getByText(/só as peças em estoque viram ocorrência/)
    ).toBeTruthy()
    expect(screen.getByText(/listadas como ignoradas/)).toBeTruthy()
    expect(screen.queryByText(/\(\d+\)/)).toBeNull()
  })

  it('manda a observação sem espaços (ou nada)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(result)
    setup(onSubmit)
    open()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({}))
    await act(async () => {})
  })

  it('mostra quantas peças foram abertas e quais foram ignoradas, com o motivo em pt', async () => {
    const onSubmit = vi.fn().mockResolvedValue(result)
    const { onClose } = setup(onSubmit)
    fireEvent.change(screen.getByLabelText('Observação'), {
      target: { value: '  fora do peso ' }
    })
    open()
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ note: 'fora do peso' })
    )
    expect(await screen.findByText('2 peças abertas')).toBeTruthy()
    expect(screen.getByText(/5 peças ignoradas/)).toBeTruthy()
    for (const [serial, motivo] of [
      ['AN-003', 'está em venda pendente'],
      ['AN-004', 'não está em estoque'],
      ['AN-005', 'está em romaneio pendente'],
      ['AN-006', 'já tem ocorrência aberta'],
      ['AN-007', 'o lote não tem fornecedor']
    ]) {
      const row = screen.getByText(serial).closest('li') as HTMLElement
      expect(row.textContent).toContain(motivo)
    }
    // O resultado fica na tela até a pessoa fechar.
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sem peça ignorada não mostra a lista', async () => {
    setup(vi.fn().mockResolvedValue({ opened: [{ id: 'o1' }], skipped: [] }))
    open()
    expect(await screen.findByText('1 peça aberta')).toBeTruthy()
    expect(screen.queryByText(/ignorada/)).toBeNull()
  })

  it('erro mantém o diálogo, sem resultado, com a observação digitada', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('409'))
    const { onClose } = setup(onSubmit)
    fireEvent.change(screen.getByLabelText('Observação'), {
      target: { value: 'riscado' }
    })
    open()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText(/peças? abertas?/)).toBeNull()
    expect(
      (screen.getByLabelText('Observação') as HTMLTextAreaElement).value
    ).toBe('riscado')
  })
})
