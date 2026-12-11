import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QualityOccurrenceDto } from '@/api/model'
import pt from '@/messages/pt.json'

const { hooks } = vi.hoisted(() => ({
  hooks: {
    useQualityOccurrences: vi.fn(),
    useBusyOccurrenceIds: vi.fn()
  }
}))
vi.mock('@/hooks/use-quality', () => hooks)
// Radix Select não abre no jsdom: um <select> nativo basta para o comportamento.
vi.mock('@/components/ui/select', async () => {
  const React = await import('react')
  const Ctx = React.createContext<{
    value: string
    onValueChange: (v: string) => void
    items: React.ReactNode
  }>({ value: '', onValueChange: () => undefined, items: null })
  const SelectContent = (_props: { children: React.ReactNode }) => null
  return {
    Select: ({
      value,
      onValueChange,
      children
    }: {
      value: string
      onValueChange: (v: string) => void
      children: React.ReactNode
    }) => {
      const content = React.Children.toArray(children).find(
        (child) => React.isValidElement(child) && child.type === SelectContent
      ) as React.ReactElement<{ children: React.ReactNode }> | undefined
      return (
        <Ctx.Provider
          value={{ value, onValueChange, items: content?.props.children }}
        >
          {children}
        </Ctx.Provider>
      )
    },
    SelectTrigger: ({ id }: { id?: string }) => {
      const ctx = React.useContext(Ctx)
      return (
        <select
          id={id}
          value={ctx.value}
          onChange={(event) => ctx.onValueChange(event.target.value)}
        >
          <option value="" />
          {ctx.items}
        </select>
      )
    },
    SelectValue: () => null,
    SelectContent,
    SelectItem: ({
      value,
      children
    }: {
      value: string
      children: React.ReactNode
    }) => <option value={value}>{children}</option>
  }
})

import { DispatchCreateDialog } from '@/components/quality/dispatch-dialog'

const occurrence = (id: string, serial: string) =>
  ({
    id,
    serialNumber: serial,
    modelName: 'Anel',
    reason: 'DAMAGE',
    daysAtSupplier: null
  }) as QualityOccurrenceDto

const suppliers = [
  { id: 's1', name: 'Fornecedor A' },
  { id: 's2', name: 'Fornecedor B' }
]

function setup(
  onSubmit: (...args: never[]) => unknown = vi.fn(),
  onClose = vi.fn()
) {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <DispatchCreateDialog
        isOpen
        suppliers={suppliers}
        onClose={onClose}
        onSubmit={onSubmit as never}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit, onClose }
}
const pickSupplier = (id: string) =>
  fireEvent.change(screen.getByLabelText('Fornecedor'), {
    target: { value: id }
  })
const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Criar remessa' }))

describe('DispatchCreateDialog', () => {
  beforeEach(() => {
    hooks.useQualityOccurrences.mockReturnValue({
      data: [occurrence('o1', 'AN-001'), occurrence('o2', 'AN-002')]
    })
    hooks.useBusyOccurrenceIds.mockReturnValue({
      ids: new Set(['o2']),
      isLoading: false
    })
  })

  it('o rótulo do fornecedor está ligado ao campo (acessível pelo nome)', () => {
    setup()
    expect(screen.getByLabelText('Fornecedor').tagName).toBe('SELECT')
  })

  it('sem fornecedor ou sem peça não envia e pede ao menos uma peça', () => {
    const { onSubmit } = setup()
    submit()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/ao menos uma peça/)
    pickSupplier('s1')
    submit()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('esconde peças já numa remessa não encerrada e envia fornecedor, notas e peças escolhidas numa só chamada', () => {
    const { onSubmit } = setup()
    pickSupplier('s1')
    expect(screen.queryByText('AN-002')).toBeNull()
    fireEvent.click(screen.getByLabelText(/AN-001/))
    fireEvent.change(screen.getByLabelText('Observações'), {
      target: { value: '  urgente ' }
    })
    submit()
    expect(onSubmit).toHaveBeenCalledWith({
      supplierId: 's1',
      notes: 'urgente',
      occurrenceIds: ['o1']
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
    pickSupplier('s1')
    fireEvent.click(screen.getByLabelText(/AN-001/))
    submit()
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('erro (409) mantém o diálogo, o fornecedor, as peças marcadas e as notas', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('409'))
    const { onClose } = setup(onSubmit)
    pickSupplier('s1')
    fireEvent.click(screen.getByLabelText(/AN-001/))
    fireEvent.change(screen.getByLabelText('Observações'), {
      target: { value: 'urgente' }
    })
    submit()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    await act(async () => {})
    expect(onClose).not.toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Fornecedor') as HTMLSelectElement).value
    ).toBe('s1')
    expect(
      (screen.getByLabelText(/AN-001/) as HTMLElement).getAttribute(
        'data-state'
      )
    ).toBe('checked')
    expect(
      (screen.getByLabelText('Observações') as HTMLTextAreaElement).value
    ).toBe('urgente')
  })
})
