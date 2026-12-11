import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import type { ModelPricesDto } from '@/api/model'
import { loadMessages } from '@/lib/i18n/load-messages'
import {
  ModelPriceLines,
  PriceOutOfRangeWarning,
  priceRangeLabel,
  priceRangeOf
} from './model-prices'
import { modelIdentityKey } from '@/lib/model-identity'

async function withIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      {ui}
    </NextIntlClientProvider>
  )
}

const brl = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(v)
    .replace(/ /g, ' ')

const prices = (extra: Partial<ModelPricesDto> = {}): ModelPricesDto => ({
  modelId: 'm1',
  inStockCount: 3,
  minPrice: 100,
  maxPrice: 120,
  prices: [
    {
      salePrice: 100,
      quantity: 2,
      batchCodes: ['aaaa1111'],
      suppliers: ['Ouro Fino'],
      lastArrivalAt: '2026-02-01T12:00:00.000Z'
    },
    {
      salePrice: 120,
      quantity: 1,
      batchCodes: ['bbbb2222', 'cccc3333'],
      suppliers: ['Brilho', 'Ouro Fino'],
      lastArrivalAt: '2026-04-01T12:00:00.000Z'
    }
  ],
  ...extra
})

describe('modelIdentityKey (front)', () => {
  it('espelha o backend: caixa, acento e espaços', () => {
    expect(modelIdentityKey('  Anel   Solitário ')).toBe('anel solitario')
  })
})

describe('priceRangeOf / priceRangeLabel', () => {
  it('faixa nula sem dados', () => {
    expect(priceRangeOf(undefined)).toBeNull()
    expect(
      priceRangeOf(prices({ minPrice: null, maxPrice: null, prices: [] }))
    ).toBeNull()
  })
  it('um valor só quando min = max; senão "min – max"', () => {
    const fmt = (v: number) => `R$${v}`
    expect(priceRangeLabel({ min: 100, max: 100 }, fmt)).toBe('R$100')
    expect(priceRangeLabel({ min: 100, max: 120 }, fmt)).toBe('R$100 – R$120')
    expect(priceRangeLabel(null, fmt)).toBe('—')
  })
})

describe('ModelPriceLines', () => {
  it('uma linha por preço, com quantidade, lotes, fornecedores e chegada', async () => {
    await withIntl(<ModelPriceLines data={prices()} />)
    expect(screen.getByText(brl(100))).toBeTruthy()
    expect(screen.getByText(brl(120))).toBeTruthy()
    expect(screen.getAllByText(/Ouro Fino/)).toHaveLength(2)
    expect(screen.getByText(/Brilho, Ouro Fino/)).toBeTruthy()
    expect(screen.getByText(/aaaa1111/)).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })
  it('sem estoque avisa que são todas as peças', async () => {
    await withIntl(<ModelPriceLines data={prices({ inStockCount: 0 })} />)
    expect(screen.getByText(/Sem estoque/)).toBeTruthy()
  })
  it('sem linhas mostra mensagem vazia, sem erro', async () => {
    await withIntl(
      <ModelPriceLines
        data={prices({
          inStockCount: 0,
          minPrice: null,
          maxPrice: null,
          prices: []
        })}
      />
    )
    expect(screen.getByText(/Nenhuma peça/)).toBeTruthy()
  })
})

describe('PriceOutOfRangeWarning', () => {
  it('avisa (sem bloquear) quando o preço de tabela sai da faixa', async () => {
    await withIntl(
      <PriceOutOfRangeWarning value="150,00" range={{ min: 100, max: 120 }} />
    )
    expect(screen.getByRole('status').textContent).toMatch(/Fora da faixa/)
  })
  it('some dentro da faixa, sem valor ou sem faixa', async () => {
    const { rerender } = await withIntl(
      <PriceOutOfRangeWarning value="110,00" range={{ min: 100, max: 120 }} />
    )
    expect(screen.queryByRole('status')).toBeNull()
    rerender(
      <NextIntlClientProvider
        locale="pt"
        messages={(await loadMessages('pt')) as never}
      >
        <PriceOutOfRangeWarning value="" range={{ min: 100, max: 120 }} />
      </NextIntlClientProvider>
    )
    expect(screen.queryByRole('status')).toBeNull()
  })
})
