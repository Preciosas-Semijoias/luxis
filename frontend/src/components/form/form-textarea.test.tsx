import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { FormTextarea } from './form-textarea'

function Harness({ max }: { max?: number }) {
  const [v, setV] = useState('')
  return (
    <FormTextarea
      aria-label="Texto"
      maxLength={max}
      value={v}
      onChange={(e) => setV(e.target.value)}
    />
  )
}

describe('FormTextarea', () => {
  it('é um textarea com 3 linhas por padrão', () => {
    render(<Harness />)
    const el = screen.getByLabelText('Texto')
    expect(el.tagName).toBe('TEXTAREA')
    expect(el).toHaveAttribute('rows', '3')
  })

  it('mostra o contador quando há limite e acompanha a digitação', () => {
    render(<Harness max={200} />)
    expect(screen.getByText('0/200')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Texto'), {
      target: { value: 'Natal brilhante' }
    })
    expect(screen.getByText('15/200')).toBeInTheDocument()
  })

  it('sem limite não mostra contador', () => {
    render(<Harness />)
    expect(screen.queryByText(/\/\d+$/)).toBeNull()
  })
})
