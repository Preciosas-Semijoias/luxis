import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { BatchItemSpecDialog } from '@/components/specs/batch-item-spec-dialog'
import { batchItem, outOfSpecItem } from '@/components/specs/fixtures'
import pt from '@/messages/pt.json'

vi.mock('@/components/ui/select', async () =>
  (await import('@/test/native-select')).nativeSelectModule()
)

function setup(
  item = batchItem(),
  onSubmit: (...args: never[]) => unknown = vi.fn(),
  onClose = vi.fn()
) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <BatchItemSpecDialog
        item={item}
        supplierName="Fornecedor A"
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit, onClose }
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Salvar conferência' }))
const alerts = () => screen.queryAllByRole('alert').map((n) => n.textContent)

describe('BatchItemSpecDialog', () => {
  it('traz o combinado do lote preenchido em pt-BR', () => {
    setup()
    expect(
      (screen.getByLabelText('Peso combinado (g)') as HTMLInputElement).value
    ).toBe('2,5')
    expect(
      (screen.getByLabelText('Tolerância de peso (%)') as HTMLInputElement)
        .value
    ).toBe('5')
  })

  it('recusa negativo, mais de 3 casas no peso, mais de 1 nos milésimos e tolerância fora de 0 a 100', () => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', '2,3571')
    type('Milésimos do laudo', '-1')
    type('Milésimos combinados', '3,25')
    type('Tolerância de peso (%)', '101')
    save()
    expect(onSubmit).not.toHaveBeenCalled()
    const text = alerts().join(' | ')
    expect(text).toMatch(/no máximo 3 casas decimais/)
    expect(text).toMatch(/negativ/)
    expect(text).toMatch(/no máximo 1 casa decimal/)
    expect(text).toMatch(/entre 0 e 100/)
  })

  it.each([
    ['250,5', 250.5],
    ['250.5', 250.5],
    ['2.357', 2.357],
    ['2,357', 2.357],
    ['1.250', 1.25],
    ['12.500', 12.5]
  ])('lê %s como %s g, sem regra de milhar', (typed, value) => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', typed)
    save()
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ measuredAvgWeightG: value })
    )
  })

  it('recusa peso ambíguo (mais de um ponto) e acima de 10 000 g', () => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', '1.250.300')
    save()
    expect(alerts().join(' | ')).toMatch(/Número inválido/)
    type('Peso médio pesado (g)', '10.000,1')
    save()
    expect(alerts().join(' | ')).toMatch(/entre 0 e 10\.000/)
    type('Peso médio pesado (g)', '1,2.3')
    save()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('acima de 500 g por peça pede confirmação explícita antes de gravar', async () => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', '750')
    save()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Confirma 750 g por peça?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ measuredAvgWeightG: 750 })
      )
    )
  })

  it('o peso combinado acima de 500 g também pede confirmação; corrigir não grava', () => {
    const { onSubmit } = setup()
    type('Peso combinado (g)', '600')
    save()
    expect(screen.getByText('Confirma 600 g por peça?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Peso combinado (g)') as HTMLInputElement).value
    ).toBe('600')
  })

  it('até 500 g grava direto', () => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', '500')
    save()
    expect(screen.queryByText(/Confirma/)).toBeNull()
    expect(onSubmit).toHaveBeenCalled()
  })

  it('peso alto e combinado alterado de item conferido pedem as duas confirmações', async () => {
    const { onSubmit } = setup(outOfSpecItem)
    type('Peso combinado (g)', '800')
    save()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Alterar o combinado deste lote?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar combinado' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
  })

  it('manda o combinado, o que veio e a referência sem espaços nas pontas', () => {
    const { onSubmit } = setup()
    type('Peso médio pesado (g)', '2,4')
    type('Milésimos do laudo', '2,5')
    fireEvent.change(screen.getByLabelText('Metal do laudo'), {
      target: { value: 'ZAMAC' }
    })
    type('Referência do laudo', '  Laudo 9 ')
    save()
    expect(onSubmit).toHaveBeenCalledWith({
      agreedWeightG: 2.5,
      agreedPlatingMilesimos: 3,
      agreedBaseMetal: 'BRASS',
      weightTolerancePct: 5,
      measuredAvgWeightG: 2.4,
      declaredPlatingMilesimos: 2.5,
      declaredBaseMetal: 'ZAMAC',
      reportRef: 'Laudo 9'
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
    const { onClose } = setup(batchItem(), onSubmit)
    save()
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('erro mantém o diálogo e o que foi digitado', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('422'))
    const { onClose } = setup(batchItem(), onSubmit)
    type('Peso médio pesado (g)', '2,4')
    type('Referência do laudo', 'Laudo 9')
    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Peso médio pesado (g)') as HTMLInputElement).value
    ).toBe('2,4')
    expect(
      (screen.getByLabelText('Referência do laudo') as HTMLInputElement).value
    ).toBe('Laudo 9')
  })

  it('item ainda não conferido grava direto, sem confirmação', () => {
    const { onSubmit } = setup()
    type('Peso combinado (g)', '3')
    save()
    expect(screen.queryByText('Alterar o combinado deste lote?')).toBeNull()
    expect(onSubmit).toHaveBeenCalled()
  })

  it('editar o combinado de um item já conferido pede confirmação', async () => {
    const { onSubmit } = setup(outOfSpecItem)
    type('Peso combinado (g)', '2,4')
    save()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Alterar o combinado deste lote?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar combinado' }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ agreedWeightG: 2.4 })
      )
    )
  })

  it('voltar da confirmação não grava e mantém o formulário', () => {
    const { onSubmit } = setup(outOfSpecItem)
    type('Peso combinado (g)', '2,4')
    save()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Peso combinado (g)') as HTMLInputElement).value
    ).toBe('2,4')
  })

  it('item conferido sem mexer no combinado também grava direto', () => {
    const { onSubmit } = setup(outOfSpecItem)
    type('Referência do laudo', 'Laudo 8')
    save()
    expect(screen.queryByText('Alterar o combinado deste lote?')).toBeNull()
    expect(onSubmit).toHaveBeenCalled()
  })

  it.each([
    ['Peso combinado (g)', '0'],
    ['Tolerância de peso (%)', '100']
  ])(
    'item com %s = %s avisa que o peso nunca reprova antes de gravar',
    async (label, value) => {
      const { onSubmit } = setup()
      type(label, value)
      save()
      expect(onSubmit).not.toHaveBeenCalled()
      expect(
        screen.getByText('Com 0 g ou 100% o peso nunca reprova')
      ).toBeTruthy()
      fireEvent.click(
        screen.getByRole('button', { name: 'Gravar assim mesmo' })
      )
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    }
  )

  it.each([
    ['peso combinado 0 g', { agreedWeightG: 0 }],
    ['tolerância de 100%', { tolerancePct: 100 }]
  ])(
    'ao abrir com %s já gravado, avisa na hora que o peso nunca reprova',
    (_name, over) => {
      setup(batchItem(over))
      expect(screen.getByRole('status').textContent).toMatch(
        /faz o peso nunca reprovar/
      )
    }
  )

  it('combinado normal abre sem aviso de peso que nunca reprova', () => {
    setup()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('os campos de peso explicam a regra do ponto e da vírgula', () => {
    setup()
    expect(screen.getAllByText(/Use vírgula para decimais/).length).toBe(2)
  })

  it('tolerância de 100% já existente e não mexida não reabre o aviso', async () => {
    const { onSubmit } = setup(batchItem({ tolerancePct: 100 }))
    type('Peso médio pesado (g)', '2,4')
    save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(
      screen.queryByText('Com 0 g ou 100% o peso nunca reprova')
    ).toBeNull()
  })
})
