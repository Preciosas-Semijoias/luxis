import { describe, expect, it } from 'vitest'
import {
  CATALOG_PAGE_SIZE,
  catalogHref,
  normalizeCatalogParams,
  totalPages
} from './catalog-params'

const UUID = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'

describe('normalizeCatalogParams', () => {
  it('usa padroes quando nao ha parametros', () => {
    expect(normalizeCatalogParams({})).toEqual({
      page: 1,
      q: '',
      category: undefined
    })
  })

  it('aceita valores validos', () => {
    expect(
      normalizeCatalogParams({ page: '3', q: '  colar  ', category: UUID })
    ).toEqual({ page: 3, q: 'colar', category: UUID })
  })

  it('page invalido volta para 1', () => {
    for (const page of ['0', '-2', 'abc', '1.5', '', '99999999', '1e3']) {
      expect(normalizeCatalogParams({ page }).page).toBe(1)
    }
  })

  it('category que nao e UUID e ignorada', () => {
    expect(
      normalizeCatalogParams({ category: 'aneis' }).category
    ).toBeUndefined()
    expect(
      normalizeCatalogParams({ category: `${UUID}'; drop` }).category
    ).toBeUndefined()
  })

  it('q e aparado, sem controles e limitado a 80 caracteres', () => {
    expect(normalizeCatalogParams({ q: 'a'.repeat(200) }).q).toHaveLength(80)
    expect(normalizeCatalogParams({ q: ' a\u0000b\n c ' }).q).toBe('ab c')
    expect(normalizeCatalogParams({ q: '   ' }).q).toBe('')
  })

  it('usa o primeiro valor quando o parametro se repete', () => {
    expect(normalizeCatalogParams({ page: ['2', '5'], q: ['x', 'y'] })).toEqual(
      { page: 2, q: 'x', category: undefined }
    )
  })
})

describe('catalogHref', () => {
  it('omite padroes', () => {
    expect(catalogHref({})).toBe('/catalogo')
    expect(catalogHref({ page: 1, q: '' })).toBe('/catalogo')
  })
  it('monta a query codificada', () => {
    expect(catalogHref({ q: 'colar dourado', category: UUID, page: 2 })).toBe(
      `/catalogo?category=${UUID}&q=colar+dourado&page=2`
    )
  })
})

describe('totalPages', () => {
  it('arredonda para cima e tem minimo 1', () => {
    expect(totalPages(0)).toBe(1)
    expect(totalPages(CATALOG_PAGE_SIZE)).toBe(1)
    expect(totalPages(CATALOG_PAGE_SIZE + 1)).toBe(2)
  })
})

describe('campanha', () => {
  it('aceita slug valido e normaliza', () => {
    expect(normalizeCatalogParams({ campanha: 'natal-2026' }).campanha).toBe(
      'natal-2026'
    )
    expect(
      normalizeCatalogParams({ campanha: ['dia-das-maes', 'x'] }).campanha
    ).toBe('dia-das-maes')
  })
  it('invalido vira undefined', () => {
    for (const campanha of [
      '',
      'Natal',
      'a b',
      '../x',
      '-a',
      'a--b',
      'x'.repeat(81),
      '<script>'
    ]) {
      expect(normalizeCatalogParams({ campanha }).campanha).toBeUndefined()
    }
  })
  it('catalogHref carrega a campanha', () => {
    expect(catalogHref({ campanha: 'natal', q: 'anel' })).toBe(
      '/catalogo?campanha=natal&q=anel'
    )
    expect(catalogHref({ campanha: 'natal' })).toBe('/catalogo?campanha=natal')
  })
})
