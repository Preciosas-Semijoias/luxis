import { describe, expect, it } from 'vitest'
import { groupPriceRange, groupProductsByModel } from './product-picker'

const piece = (id: string, modelId: string, salePrice: string) => ({
  id,
  modelId,
  serialNumber: `SN-${id}`,
  salePrice
})

describe('groupProductsByModel', () => {
  it('peças do mesmo modelo em preços diferentes formam um grupo só', () => {
    const groups = groupProductsByModel(
      [
        piece('1', 'm1', '100'),
        piece('2', 'm1', '120'),
        piece('3', 'm2', '50')
      ],
      [
        { id: 'm1', name: { value: 'Anel' } },
        { id: 'm2', name: { value: 'Brinco' } }
      ],
      '—'
    )
    expect(groups.map((g) => [g.title, g.items.length])).toEqual([
      ['Anel', 2],
      ['Brinco', 1]
    ])
  })
})

describe('groupPriceRange', () => {
  it('menor e maior preço das peças do grupo', () => {
    expect(
      groupPriceRange([
        { id: '1', label: 'a', price: 120 },
        { id: '2', label: 'b', price: 100 },
        { id: '3', label: 'c' }
      ])
    ).toEqual({ min: 100, max: 120 })
  })
  it('sem preço, nulo', () => {
    expect(groupPriceRange([{ id: '1', label: 'a' }])).toBeNull()
  })
})
