import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FormDateTimePicker } from './form-date-time-picker'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))

describe('FormDateTimePicker', () => {
  it('mostra a data e a hora no formato brasileiro', () => {
    render(<FormDateTimePicker value="2026-12-01T10:30" onChange={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveTextContent('01/12/2026 10:30')
  })

  it('sem valor mostra o placeholder', () => {
    render(
      <FormDateTimePicker value="" onChange={vi.fn()} placeholder="Escolha" />
    )
    expect(screen.getByRole('button')).toHaveTextContent('Escolha')
  })

  it('escolher o dia mantém a hora e devolve AAAA-MM-DDTHH:mm', () => {
    const onChange = vi.fn()
    render(<FormDateTimePicker value="2026-12-01T10:30" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))
    fireEvent.click(screen.getByRole('button', { name: /15 de dezembro/i }))
    expect(onChange).toHaveBeenCalledWith('2026-12-15T10:30')
  })

  it('escolher o dia sem valor anterior usa 00:00', () => {
    const onChange = vi.fn()
    render(<FormDateTimePicker value="" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))
    const day = screen.getAllByRole('button', { name: /de .* de \d{4}/i })[0]
    fireEvent.click(day)
    expect(onChange.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-\d{2}T00:00$/)
  })

  it('mudar a hora mantém o dia', () => {
    const onChange = vi.fn()
    render(<FormDateTimePicker value="2026-12-01T10:30" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))
    fireEvent.change(screen.getByLabelText('time'), {
      target: { value: '18:45' }
    })
    expect(onChange).toHaveBeenCalledWith('2026-12-01T18:45')
  })
})
