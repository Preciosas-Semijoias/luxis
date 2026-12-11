import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { PieceWeightDialog } from '@/components/specs/piece-weight-dialog'
import pt from '@/messages/pt.json'

vi.mock('@/components/ui/select', async () =>
  (await import('@/test/native-select')).nativeSelectModule()
)

const target = {
  modelName: 'Anel Solitário',
  pieces: [
    { id: 'p1', serialNumber: 'AN-001', measuredWeightG: '2.500' },
    { id: 'p2', serialNumber: 'AN-002', measuredWeightG: null }
  ]
}

function setup(
  onSubmit: (...args: never[]) => unknown = vi.fn(),
  onClose = vi.fn(),
  t = target
) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <PieceWeightDialog
        target={t}
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit, onClose }
}
const pick = (id: string) =>
  fireEvent.change(screen.getByLabelText('Peça'), { target: { value: id } })
const weight = (v: string) =>
  fireEvent.change(screen.getByLabelText('Peso da peça (g)'), {
    target: { value: v }
  })

describe('PieceWeightDialog', () => {
  it('explica que a vírgula é o decimal e que 1.250 vale 1,25 g', () => {
    setup()
    expect(screen.getByText(/Use vírgula para decimais/).textContent).toMatch(
      /1\.250 vale 1,25 g/
    )
  })

  it('grava o peso da peça escolhida', () => {
    const { onSubmit } = setup()
    pick('p2')
    weight('2,357')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    expect(onSubmit).toHaveBeenCalledWith('p2', 2.357)
  })

  it('mostra o peso atual da peça escolhida (ou que não tem peso próprio)', () => {
    setup()
    pick('p1')
    expect(screen.getByText('Peso atual: 2,5 g')).toBeTruthy()
    pick('p2')
    expect(
      screen.getByText('Sem peso próprio: vale o peso médio do item.')
    ).toBeTruthy()
  })

  it('Remover só aparece quando a peça escolhida tem peso próprio', () => {
    setup()
    const remove = () =>
      screen.queryByRole('button', { name: 'Remover peso próprio' })
    expect(remove()).toBeNull() // nenhuma peça escolhida
    pick('p2')
    expect(remove()).toBeNull() // sem peso próprio
    pick('p1')
    expect(remove()).not.toBeNull()
  })

  it('recusa 0 g (e 0,000) sem gravar', () => {
    const { onSubmit } = setup()
    pick('p1')
    const saveBtn = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    weight('0')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/maior que 0/)
    weight('0,000')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/maior que 0/)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('remover o peso próprio manda null', () => {
    const { onSubmit } = setup()
    pick('p1')
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover peso próprio' })
    )
    expect(onSubmit).toHaveBeenCalledWith('p1', null)
  })

  it('exige a peça, o valor, no máximo 3 casas e nada negativo', () => {
    const { onSubmit } = setup()
    const saveBtn = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/Escolha a peça/)
    pick('p1')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/Informe o peso/)
    weight('2,3571')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(
      /no máximo 3 casas decimais/
    )
    weight('-1')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/negativ/)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('lê "2.357" como 2,357 g e recusa mais de um ponto e acima de 10 000 g', () => {
    const { onSubmit } = setup()
    pick('p1')
    const saveBtn = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    weight('2.357')
    saveBtn()
    expect(onSubmit).toHaveBeenCalledWith('p1', 2.357)
    vi.mocked(onSubmit).mockClear()
    weight('1.2.3')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/Número inválido/)
    weight('10.000,1')
    saveBtn()
    expect(screen.getByRole('alert').textContent).toMatch(/entre 0 e 10\.000/)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('acima de 500 g por peça pede confirmação explícita', async () => {
    const { onSubmit } = setup()
    pick('p1')
    weight('750')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Confirma 750 g por peça?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('p1', 750))
  })

  it('com uma só peça ela já vem escolhida', () => {
    const { onSubmit } = setup(vi.fn(), vi.fn(), {
      ...target,
      pieces: [target.pieces[0]]
    })
    weight('1,5')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    expect(onSubmit).toHaveBeenCalledWith('p1', 1.5)
  })

  it('erro mantém o diálogo e o digitado; sucesso fecha', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('404'))
    const { onClose } = setup(onSubmit)
    pick('p1')
    weight('2,5')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Peso da peça (g)') as HTMLInputElement).value
    ).toBe('2,5')
    onSubmit.mockResolvedValueOnce(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peso' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })
})
