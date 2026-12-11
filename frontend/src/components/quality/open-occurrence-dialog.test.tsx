import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { OpenOccurrenceDialog } from '@/components/quality/open-occurrence-dialog'
import pt from '@/messages/pt.json'

const target = { id: 'p1', serial: 'AN-001', modelName: 'Anel Solitário' }

function setup(
  onSubmit: (...args: never[]) => unknown = vi.fn(),
  onClose = vi.fn()
) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <OpenOccurrenceDialog
        target={target}
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit, onClose }
}
const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Reservar peça' }))

describe('OpenOccurrenceDialog', () => {
  it('motivo "Outro" sem detalhe não envia e mostra o aviso', () => {
    const { onSubmit } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }))
    submit()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/Descreva o problema/)
  })

  it('envia peça, motivo, origem e o detalhe sem espaços nas pontas', async () => {
    const { onSubmit } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Escurecimento' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Descoberto depois' }))
    fireEvent.change(screen.getByLabelText('Detalhe do problema'), {
      target: { value: '  manchou no banho  ' }
    })
    submit()
    expect(onSubmit).toHaveBeenCalledWith({
      productId: 'p1',
      reason: 'TARNISH',
      origin: 'LATER',
      reasonNote: 'manchou no banho'
    })
  })

  it('"Fora do combinado" nasce só do item: não é escolhível no registro manual', () => {
    setup()
    expect(
      screen.queryByRole('radio', { name: 'Fora do combinado' })
    ).toBeNull()
    expect(screen.getAllByRole('radio').length).toBe(4 + 2) // 4 motivos + 2 origens
  })

  it('sem detalhe (motivo comum) não manda reasonNote', () => {
    const { onSubmit } = setup()
    submit()
    expect(onSubmit).toHaveBeenCalledWith({
      productId: 'p1',
      reason: 'DAMAGE',
      origin: 'ARRIVAL'
    })
  })

  it('só fecha depois do sucesso', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const { onClose } = setup(onSubmit)
    submit()
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('erro (409) mantém o diálogo e o que foi digitado', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('409'))
    const { onClose } = setup(onSubmit)
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }))
    fireEvent.change(screen.getByLabelText('Detalhe do problema'), {
      target: { value: 'riscou' }
    })
    submit()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Detalhe do problema') as HTMLTextAreaElement)
        .value
    ).toBe('riscou')
    expect(
      (
        screen.getByRole('radio', { name: 'Outro' }) as HTMLButtonElement
      ).getAttribute('aria-checked')
    ).toBe('true')
  })
})
