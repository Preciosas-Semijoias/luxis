import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import type { CartRuleDto } from '@/api/model'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { CartRuleDetailPanel } from './cart-rule-detail-panel'
import { cartRuleFixture } from './fixtures'

const messages = await loadMessages('pt')

function setup(rule: CartRuleDto = cartRuleFixture()) {
  const onEnd = vi.fn().mockResolvedValue(undefined)
  const onDuplicate = vi.fn().mockResolvedValue(undefined)
  const onEdit = vi.fn()
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <TooltipProvider>
        <CartRuleDetailPanel
          rule={rule}
          onEdit={onEdit}
          onEnd={onEnd}
          onDuplicate={onDuplicate}
        />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
  return { onEnd, onDuplicate, onEdit }
}

describe('CartRuleDetailPanel', () => {
  it('mostra o resumo, os usos e a condição', () => {
    setup()
    expect(screen.getByText('Natal 10%')).toBeInTheDocument()
    expect(screen.getByText('NATAL10')).toBeInTheDocument()
    expect(screen.getByText(/10% de desconto/)).toBeInTheDocument()
    expect(screen.getByTestId('usage')).toHaveTextContent('4')
    expect(screen.getByTestId('usage')).toHaveTextContent('45')
  })

  it('copia o código', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('NATAL10'))
  })

  it('regra automática não tem botão de copiar', () => {
    setup(cartRuleFixture({ code: null }))
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull()
    expect(screen.getByText('Automática')).toBeInTheDocument()
  })

  it('Encerrar e Duplicar pedem confirmação', async () => {
    const { onEnd, onDuplicate } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }))
    expect(onEnd).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar agora' }))
    await waitFor(() => expect(onEnd).toHaveBeenCalledWith('r1'))
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }))
    expect(onDuplicate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar regra' }))
    await waitFor(() => expect(onDuplicate).toHaveBeenCalledWith('r1'))
  })

  it('encerrada à mão não oferece Encerrar', () => {
    setup(
      cartRuleFixture({ endedAt: '2026-12-05T00:00:00.000Z', status: 'ENDED' })
    )
    expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull()
  })
})
