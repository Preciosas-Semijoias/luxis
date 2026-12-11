import { fireEvent, render, screen, within } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { Form } from '@/components/ui/form'
import { AddressFields } from './address-fields'
import { federativeUnits } from './enums'

// O combobox (cmdk) precisa de APIs que o jsdom não traz.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)
Element.prototype.scrollIntoView = () => {}

const texts: Record<string, string> = {
  federativeUnit: 'UF',
  federativeUnitSearch: 'Buscar estado ou UF',
  federativeUnitEmpty: 'Nenhum estado encontrado',
  select: 'Selecione'
}

let current = ''

function Harness() {
  const form = useForm({
    defaultValues: {
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: 'SP'
    }
  })
  current = form.watch('state')
  return (
    <Form {...form}>
      <AddressFields
        form={form}
        isLoading={false}
        t={(key) => texts[key] ?? key}
        federativeUnits={[...federativeUnits]}
      />
    </Form>
  )
}

describe('AddressFields: UF', () => {
  it('mostra a UF atual e filtra por sigla ou nome do estado', () => {
    render(<Harness />)
    const trigger = screen.getByRole('combobox')
    expect(trigger).toHaveTextContent('SP · São Paulo')

    fireEvent.click(trigger)
    fireEvent.change(screen.getByPlaceholderText('Buscar estado ou UF'), {
      target: { value: 'minas' }
    })
    const list = within(screen.getByRole('listbox'))
    expect(list.getByText('MG · Minas Gerais')).toBeInTheDocument()
    expect(list.queryByText('SP · São Paulo')).not.toBeInTheDocument()
  })

  it('grava só a sigla de 2 letras ao escolher', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.change(screen.getByPlaceholderText('Buscar estado ou UF'), {
      target: { value: 'rj' }
    })
    fireEvent.click(screen.getByText('RJ · Rio de Janeiro'))
    expect(current).toBe('RJ')
  })

  it('avisa quando nada confere', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.change(screen.getByPlaceholderText('Buscar estado ou UF'), {
      target: { value: 'zzz' }
    })
    expect(screen.getByText('Nenhum estado encontrado')).toBeInTheDocument()
  })
})
