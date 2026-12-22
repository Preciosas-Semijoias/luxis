import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'
import { UserProductsDialog } from './user-products-dialog'

vi.mock('@/hooks/use-users', () => ({
  useGetUserProducts: () => ({
    isLoading: false,
    isError: false,
    data: [
      ['1', 'Lua', '99.90'],
      ['2', 'Gota', '50.00'],
      ['3', 'Lua', '119.90']
    ].map(([id, modelName, price]) => ({
      id,
      serialNumber: { value: `S-${id}` },
      modelName: { value: modelName },
      salePrice: { value: price },
      status: 'ASSIGNED'
    }))
  })
}))

it('mostra cada modelo uma vez e todas as peças com seu preço', () => {
  render(
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <UserProductsDialog
        userId="u"
        userName="Ana"
        open
        onOpenChange={vi.fn()}
      />
    </NextIntlClientProvider>
  )
  expect(screen.getAllByText('Lua')).toHaveLength(1)
  expect(screen.getByText('×2')).toBeInTheDocument()
  expect(screen.getByText('S-3').closest('tr')).toHaveTextContent('119,90')
  expect(screen.getByText('S-1').closest('tr')).toHaveTextContent('99,90')
})
