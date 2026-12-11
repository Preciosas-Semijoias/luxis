import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'
import { ProductDialog } from '@/components/products/product-dialog'
import { toProductsPageParams } from '@/components/products/products-query'
import { UserProductsDialog } from '@/components/users/user-products-dialog'
import { PRODUCT_STATUSES } from '@/lib/quality'
import type { Product } from '@/lib/api-types'

vi.mock('@/hooks/use-users', () => ({
  useGetUserProducts: () => ({
    isLoading: false,
    isError: false,
    data: ['QUARANTINE', 'AT_SUPPLIER', 'LOST'].map((status) => ({
      id: status,
      serialNumber: { value: `SER-${status}` },
      modelName: { value: 'Modelo' },
      salePrice: { value: '10.00' },
      status
    }))
  })
}))

const NEW_STATES = ['QUARANTINE', 'AT_SUPPLIER', 'LOST'] as const
const LABELS = {
  pt: {
    QUARANTINE: 'Reservada',
    AT_SUPPLIER: 'Com o fornecedor',
    LOST: 'Perdida'
  },
  en: { QUARANTINE: 'Reserved', AT_SUPPLIER: 'At supplier', LOST: 'Lost' }
} as const

const product = (status: string) =>
  ({
    id: 'p1',
    serialNumber: { value: 'AN-001' },
    unitCost: { value: '40.00' },
    salePrice: { value: '90.00' },
    modelId: 'm1',
    batchId: 'b1',
    status
  }) as unknown as Product

describe('rótulos dos estados novos da peça', () => {
  for (const [locale, messages] of [
    ['pt', pt],
    ['en', en]
  ] as const) {
    it(`tabela e dialog têm rótulo para todos os estados (${locale})`, () => {
      for (const status of PRODUCT_STATUSES) {
        for (const ns of ['ProductsTable', 'ProductDialog'] as const) {
          const label = (
            messages[ns].statuses as Record<string, string | undefined>
          )[status]
          expect(label, `${ns}.statuses.${status}`).toBeTruthy()
          expect(label).not.toBe(status)
        }
      }
      for (const status of NEW_STATES) {
        expect(messages.ProductsTable.statuses[status]).toBe(
          LABELS[locale][status]
        )
      }
    })

    it(`dialog da peça mostra o rótulo legível (${locale})`, () => {
      for (const status of NEW_STATES) {
        const { unmount } = render(
          <NextIntlClientProvider locale={locale} messages={messages}>
            <ProductDialog
              product={product(status)}
              models={[]}
              isOpen
              onClose={vi.fn()}
              onSave={vi.fn()}
            />
          </NextIntlClientProvider>
        )
        const values = screen
          .getAllByRole('textbox')
          .map((el) => (el as HTMLInputElement).value)
        expect(values).toContain(LABELS[locale][status])
        expect(values).not.toContain(status)
        unmount()
      }
    })
  }

  for (const [locale, messages] of [
    ['pt', pt],
    ['en', en]
  ] as const) {
    it(`estoque da revendedora mostra rótulo e textos no idioma (${locale})`, () => {
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <UserProductsDialog
            userId="u1"
            userName="Ana"
            open
            onOpenChange={vi.fn()}
          />
        </NextIntlClientProvider>
      )
      for (const status of NEW_STATES) {
        expect(screen.getByText(LABELS[locale][status])).toBeTruthy()
        expect(screen.queryByText(status)).toBeNull()
      }
      expect(
        screen.getByText(
          locale === 'pt' ? 'Produtos de Ana' : 'Products of Ana'
        )
      ).toBeTruthy()
      expect(
        screen.getByText(
          locale === 'pt' ? 'Total: 3 produtos' : 'Total: 3 products'
        )
      ).toBeTruthy()
      expect(
        screen.getByText(locale === 'pt' ? 'Situação' : 'Status')
      ).toBeTruthy()
    })
  }
})

describe('filtro de status da tabela de peças', () => {
  const base = {
    pageIndex: 0,
    pageSize: 50,
    sorting: [],
    columnFilters: [],
    globalFilter: ''
  }

  it('aba e filtro de coluna aceitam os estados novos', () => {
    expect(
      toProductsPageParams({ ...base, viewId: 'AT_SUPPLIER' }).status
    ).toEqual(['AT_SUPPLIER'])
    expect(
      toProductsPageParams({
        ...base,
        columnFilters: [{ id: 'status', value: ['QUARANTINE', 'LOST', 'X'] }]
      }).status
    ).toEqual(['QUARANTINE', 'LOST'])
  })
})
