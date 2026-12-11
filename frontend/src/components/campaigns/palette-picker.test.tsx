import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { PalettePicker } from './palette-picker'

const h = vi.hoisted(() => ({ loading: false }))
vi.mock('@/hooks/use-campaigns', () => ({
  useCampaignPalettes: () => ({
    isLoading: h.loading,
    data: h.loading
      ? undefined
      : [
          {
            key: 'padrao',
            label: 'Padrão',
            tokens: {
              primary: '#111111',
              secondary: '#222222',
              background: '#ffffff',
              text: '#000000'
            }
          },
          {
            key: 'vinho',
            label: 'Vinho',
            tokens: {
              primary: '#aa1122',
              secondary: '#bbccdd',
              background: '#ffffff',
              text: '#000000'
            }
          }
        ]
  })
}))

const messages = await loadMessages('pt')
const setup = (value = 'padrao') => {
  const onChange = vi.fn()
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <PalettePicker value={value} onChange={onChange} />
    </NextIntlClientProvider>
  )
  return { onChange }
}

describe('PalettePicker', () => {
  it('mostra as paletas do servidor com amostras e marca a escolhida', () => {
    setup('vinho')
    expect(screen.getByRole('radio', { name: 'Vinho' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    expect(screen.getByRole('radio', { name: 'Padrão' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
    const primary = screen
      .getByRole('radio', { name: 'Vinho' })
      .querySelector('[data-swatch="primary"]') as HTMLElement
    expect(primary.style.backgroundColor).toBe('rgb(170, 17, 34)')
  })

  it('clicar escolhe a paleta', () => {
    const { onChange } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Vinho' }))
    expect(onChange).toHaveBeenCalledWith('vinho')
  })

  it('enquanto carrega mostra o aviso', () => {
    h.loading = true
    setup()
    expect(screen.getByText(/Carregando/)).toBeInTheDocument()
    h.loading = false
  })
})
