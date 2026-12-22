import { render, screen } from '@testing-library/react'
import { PhoneNumberUtil } from 'google-libphonenumber'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { SaleReceiptPDF } from './sale-receipt-pdf'

vi.mock('@react-pdf/renderer', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    Document: Box,
    Page: Box,
    View: Box,
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    Image: () => null,
    StyleSheet: { create: (s: unknown) => s },
    Font: { register: () => {} }
  }
})

const product = (
  id: string,
  modelName: string,
  salePrice: string,
  appliedPrice: string | null = null
) => ({
  id,
  serialNumber: `S-${id}`,
  salePrice,
  appliedPrice,
  modelName,
  modelId: modelName,
  categoryName: 'Brincos',
  categoryId: 'c'
})

it('comprovante traz o modelo uma vez, com o preço cobrado', () => {
  render(
    <SaleReceiptPDF
      locale="pt"
      phoneUtil={PhoneNumberUtil.getInstance()}
      labels={{ paymentMethods: {}, items: 'itens', item: 'item' } as never}
      sale={
        {
          id: '12345678-aaaa',
          saleDate: '2026-12-22T12:00:00.000Z',
          customerName: 'Ana',
          customerPhone: '+5511987654321',
          paymentMethod: 'PIX',
          numberInstallments: 1,
          totalAmount: '400.00',
          products: [
            product('1', 'Lua', '100.00'),
            product('2', 'Gota', '60.00'),
            product('3', 'Lua', '125.00', '90.00'),
            product('4', 'Gota', '60.00'),
            product('5', 'Sol', '30.00')
          ]
        } as never
      }
    />
  )
  const all = document.body.textContent?.replace(/\s/g, ' ') ?? ''
  expect(screen.getAllByText(/^Lua/)).toHaveLength(1)
  expect(screen.getByText('Lua ×2')).toBeInTheDocument()
  expect(all).toContain('R$ 190,00')
  expect(all).toContain('R$ 90,00')
  expect(all).not.toContain('R$ 125,00')
  expect(all).toContain('S-2, S-4')
  expect(all).toContain('R$ 60,00 cada')
  expect(screen.getByText('Sol')).toBeInTheDocument()
})

afterEach(() => vi.unstubAllEnvs())

it('mostra o dia da venda, não o anterior (data sem hora no fuso do Brasil)', () => {
  vi.stubEnv('TZ', 'America/Sao_Paulo')
  render(
    <SaleReceiptPDF
      locale="pt"
      phoneUtil={PhoneNumberUtil.getInstance()}
      labels={{ paymentMethods: {} } as never}
      sale={
        {
          id: '12345678-aaaa',
          saleDate: '2026-12-06',
          customerName: 'Ana',
          paymentMethod: 'PIX',
          totalAmount: '0',
          products: []
        } as never
      }
    />
  )
  expect(screen.getByText('6 de dezembro de 2026')).toBeInTheDocument()
})
