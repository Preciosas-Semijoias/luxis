import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'
import { ItemDecisionList } from './item-decisions'

it('modelo aparece uma vez e a decisão continua por peça', () => {
  const onDecide = vi.fn()
  const item = (id: string, modelName: string | null) => ({
    productId: id,
    modelName,
    title: modelName ?? id,
    subtitle: `S-${id}`,
    status: 'PENDING' as const
  })
  render(
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <ItemDecisionList
        doneLabel="Devolvida"
        permissions={{ accept: true }}
        onDecide={onDecide}
        items={[item('1', 'Lua'), item('2', 'Gota'), item('3', 'Lua')]}
      />
    </NextIntlClientProvider>
  )
  expect(screen.getAllByText('Lua')).toHaveLength(1)
  expect(screen.getByText('×2')).toBeInTheDocument()
  const accept = screen.getAllByRole('button', { name: /Aceitar|Aprovar/ })
  expect(accept).toHaveLength(3)
  const row = screen.getByText('S-3').closest('li') as HTMLElement
  fireEvent.click(row.querySelector('button') as HTMLElement)
  expect(onDecide).toHaveBeenCalledWith({ productId: '3', status: 'ACCEPTED' })
})
