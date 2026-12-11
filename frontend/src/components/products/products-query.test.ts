import { describe, expect, it } from 'vitest'
import { toProductsPageParams } from './products-query'

const base = {
  pageIndex: 0,
  pageSize: 50,
  sorting: [],
  columnFilters: [],
  globalFilter: ''
}

describe('toProductsPageParams', () => {
  it('traduz página (base 1) e tamanho', () => {
    expect(
      toProductsPageParams({ ...base, pageIndex: 2, pageSize: 25 })
    ).toEqual({ page: 3, limit: 25 })
  })

  it('mapeia busca e ordenação para os campos da API', () => {
    const params = toProductsPageParams({
      ...base,
      globalFilter: '  anel  ',
      sorting: [{ id: 'price', desc: true }]
    })
    expect(params).toMatchObject({ search: 'anel', sort: 'salePrice:desc' })
  })

  it('ignora ordenação de coluna sem equivalente no servidor', () => {
    const params = toProductsPageParams({
      ...base,
      sorting: [{ id: 'holderName', desc: false }]
    })
    expect(params.sort).toBeUndefined()
  })

  it('a aba de status vence o filtro de coluna', () => {
    const params = toProductsPageParams({
      ...base,
      viewId: 'SOLD',
      columnFilters: [{ id: 'status', value: ['IN_STOCK'] }]
    })
    expect(params.status).toEqual(['SOLD'])
  })

  it('aba "all" usa o filtro de coluna e descarta status inválido', () => {
    const params = toProductsPageParams({
      ...base,
      viewId: 'all',
      columnFilters: [{ id: 'status', value: ['IN_STOCK', 'BOGUS'] }]
    })
    expect(params.status).toEqual(['IN_STOCK'])
  })

  it('traduz filtros de modelo, categoria, fornecedor, preço e chegada', () => {
    const params = toProductsPageParams({
      ...base,
      columnFilters: [
        { id: 'modelName', value: ['m1'] },
        { id: 'categoryName', value: ['c1', 'c2'] },
        { id: 'supplierName', value: ['s1'] },
        { id: 'price', value: [10, undefined] },
        { id: 'arrivalDate', value: { from: '2026-01-01', to: '2026-02-01' } }
      ]
    })
    expect(params).toMatchObject({
      modelId: ['m1'],
      categoryId: ['c1', 'c2'],
      supplierId: ['s1'],
      minPrice: 10,
      arrivedFrom: '2026-01-01',
      arrivedTo: '2026-02-01'
    })
    expect(params.maxPrice).toBeUndefined()
  })

  it('limita a busca a 80 caracteres', () => {
    const params = toProductsPageParams({
      ...base,
      globalFilter: 'a'.repeat(200)
    })
    expect(params.search).toHaveLength(80)
  })
})
