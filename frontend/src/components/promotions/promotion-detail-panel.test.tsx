import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { promotionFixture } from './fixtures'
import { PromotionDetailPanel } from './promotion-detail-panel'

const messages = await loadMessages('pt')

function setup(promotion = promotionFixture()) {
  const onEdit = vi.fn()
  const onEnd = vi.fn().mockResolvedValue(undefined)
  const onDuplicate = vi.fn().mockResolvedValue(undefined)
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <TooltipProvider>
        <PromotionDetailPanel
          promotion={promotion}
          onEdit={onEdit}
          onEnd={onEnd}
          onDuplicate={onDuplicate}
        />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
  return { onEdit, onEnd, onDuplicate }
}

describe('PromotionDetailPanel', () => {
  it('mostra por alvo consumidas, reservadas, restam e limite', () => {
    setup()
    expect(screen.getByText('Brinco Lua')).toBeInTheDocument()
    expect(screen.getByText(/Consumidas/)).toBeInTheDocument()
    expect(screen.getByText(/Reservadas/)).toBeInTheDocument()
    expect(screen.getByText(/Restam/)).toBeInTheDocument()
  })

  it('Encerrar pede confirmação antes de chamar', async () => {
    const { onEnd } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }))
    expect(onEnd).not.toHaveBeenCalled()
    expect(screen.getByText('Encerrar a promoção agora?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar agora' }))
    await waitFor(() => expect(onEnd).toHaveBeenCalledWith('p1'))
  })

  it('cancelar a confirmação não encerra', () => {
    const { onEnd } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('Duplicar pede confirmação antes de abrir o rascunho', async () => {
    const { onDuplicate } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }))
    expect(onDuplicate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar promoção' }))
    await waitFor(() => expect(onDuplicate).toHaveBeenCalledWith('p1'))
  })

  it('promoção já encerrada não oferece Encerrar', () => {
    setup(
      promotionFixture({ status: 'ENDED', endedAt: '2026-12-05T00:00:00Z' })
    )
    expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Duplicar' })).toBeInTheDocument()
  })

  it('Editar chama o formulário', () => {
    const { onEdit } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(onEdit).toHaveBeenCalled()
  })
})
