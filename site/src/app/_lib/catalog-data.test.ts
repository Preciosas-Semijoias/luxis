import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listPublicCatalog: vi.fn(),
  listPublicCategories: vi.fn(),
  getPublicCatalogItem: vi.fn()
}))
vi.mock('@/api', () => api)

import {
  getCatalogItem,
  getCatalogPage,
  getCategories,
  listAllCatalogSlugs
} from './catalog-data'

const item = (slug: string) => ({ slug, name: slug })

beforeEach(() => vi.resetAllMocks())

describe('getCatalogPage', () => {
  it('devolve os dados e repassa so os filtros informados', async () => {
    api.listPublicCatalog.mockResolvedValue({
      status: 200,
      data: { items: [item('a')], total: 1, page: 1, limit: 12 }
    })
    const res = await getCatalogPage({ page: 2, q: 'x', category: undefined })
    expect(res).toEqual({
      ok: true,
      data: { items: [item('a')], total: 1, page: 1, limit: 12 }
    })
    expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
      page: 2,
      q: 'x',
      limit: 12
    })
  })
  it('status diferente de 200 ou excecao viram erro', async () => {
    api.listPublicCatalog.mockResolvedValue({ status: 500, data: {} })
    expect(
      await getCatalogPage({ page: 1, q: '', category: undefined })
    ).toEqual({ ok: false })
    api.listPublicCatalog.mockRejectedValue(new Error('fora'))
    expect(
      await getCatalogPage({ page: 1, q: '', category: undefined })
    ).toEqual({ ok: false })
  })
})

describe('getCatalogPage com campanha', () => {
  it('repassa a campanha ao backend como `campaign`', async () => {
    api.listPublicCatalog.mockResolvedValue({
      status: 200,
      data: { items: [], total: 0, page: 1, limit: 12 }
    })
    await getCatalogPage({
      page: 1,
      q: '',
      category: undefined,
      campanha: 'natal'
    })
    expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
      page: 1,
      limit: 12,
      campaign: 'natal'
    })
  })
})

describe('getCategories', () => {
  it('lista vazia em falha', async () => {
    api.listPublicCategories.mockRejectedValue(new Error('x'))
    expect(await getCategories()).toEqual([])
  })
  it('devolve as categorias', async () => {
    api.listPublicCategories.mockResolvedValue({
      status: 200,
      data: [{ id: '1', name: 'Anéis' }]
    })
    expect(await getCategories()).toEqual([{ id: '1', name: 'Anéis' }])
  })
})

describe('getCatalogItem', () => {
  it('found / not-found / error', async () => {
    api.getPublicCatalogItem.mockResolvedValueOnce({
      status: 200,
      data: item('a')
    })
    expect(await getCatalogItem('a')).toEqual({
      state: 'found',
      item: item('a')
    })
    api.getPublicCatalogItem.mockResolvedValueOnce({ status: 404 })
    expect(await getCatalogItem('b')).toEqual({ state: 'not-found' })
    api.getPublicCatalogItem.mockRejectedValueOnce(new Error('x'))
    expect(await getCatalogItem('c')).toEqual({ state: 'error' })
  })
  it('codifica o slug na URL do backend', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 404 })
    await getCatalogItem('a/../b')
    expect(api.getPublicCatalogItem.mock.calls[0][0]).toBe('a%2F..%2Fb')
  })
  it('slug vazio ou gigante nem chama o backend', async () => {
    expect(await getCatalogItem('')).toEqual({ state: 'not-found' })
    expect(await getCatalogItem('a'.repeat(300))).toEqual({
      state: 'not-found'
    })
    expect(api.getPublicCatalogItem).not.toHaveBeenCalled()
  })
})

describe('listAllCatalogSlugs', () => {
  it('pagina ate acabar', async () => {
    api.listPublicCatalog
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [item('a'), item('b')], total: 3, page: 1, limit: 48 }
      })
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [item('c')], total: 3, page: 2, limit: 48 }
      })
    expect(await listAllCatalogSlugs()).toEqual(['a', 'b', 'c'])
    expect(api.listPublicCatalog).toHaveBeenCalledTimes(2)
  })
  it('falha devolve lista vazia', async () => {
    api.listPublicCatalog.mockRejectedValue(new Error('x'))
    expect(await listAllCatalogSlugs()).toEqual([])
  })
})
