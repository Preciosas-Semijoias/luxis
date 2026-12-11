import { describe, expect, it } from 'vitest'
import {
  customerEntersPortfolio,
  formatDuration,
  patchOrderStatusInCache,
  scaleRuleDiscounts,
  formatDistanceKm,
  toOrdersPageParams,
  validNextStatuses
} from './orders'

describe('transições válidas do order', () => {
  it('NEW só vai para CONTACTED', () => {
    expect(validNextStatuses('NEW')).toEqual(['CONTACTED'])
  })
  it('CONTACTED só vai para LOST pelo PATCH (CONFIRMED sai pela confirmação)', () => {
    expect(validNextStatuses('CONTACTED')).toEqual(['LOST'])
  })
  it.each(['CONFIRMED', 'LOST', 'EXPIRED'] as const)('%s é final', (status) => {
    expect(validNextStatuses(status)).toEqual([])
  })
})

describe('cliente entra na carteira', () => {
  it('ao contatar ou vender', () => {
    expect(customerEntersPortfolio('CONTACTED')).toBe(true)
    expect(customerEntersPortfolio('CONFIRMED')).toBe(true)
  })
  it('não ao perder', () => {
    expect(customerEntersPortfolio('LOST')).toBe(false)
  })
})

describe('filtros da tabela do admin → parâmetros', () => {
  const base = { pageIndex: 2, pageSize: 50, columnFilters: [] }

  it('traduz a página para base 1', () => {
    expect(toOrdersPageParams(base)).toEqual({ page: 3, limit: 50 })
  })

  it('traduz status, revendedora e período', () => {
    expect(
      toOrdersPageParams({
        ...base,
        columnFilters: [
          { id: 'status', value: ['CONFIRMED'] },
          { id: 'resellerName', value: ['r-1'] },
          { id: 'createdAt', value: { from: '2026-12-01', to: '2026-12-31' } }
        ]
      })
    ).toEqual({
      page: 3,
      limit: 50,
      status: 'CONFIRMED',
      resellerId: 'r-1',
      start: '2026-12-01',
      end: '2026-12-31'
    })
  })

  it('traduz a busca (aparada, no máximo 80 caracteres); vazia some', () => {
    expect(
      toOrdersPageParams({ ...base, globalFilter: '  brinco  ' }).search
    ).toBe('brinco')
    expect(
      toOrdersPageParams({ ...base, globalFilter: 'a'.repeat(120) }).search
    ).toBe('a'.repeat(80))
    expect(toOrdersPageParams({ ...base, globalFilter: '   ' })).toEqual({
      page: 3,
      limit: 50
    })
  })

  it('ordenar pela coluna Status pede sort=status (qualquer sentido); outras colunas não ordenam', () => {
    for (const desc of [false, true]) {
      expect(
        toOrdersPageParams({ ...base, sorting: [{ id: 'status', desc }] }).sort
      ).toBe('status')
    }
    expect(
      toOrdersPageParams({
        ...base,
        sorting: [{ id: 'createdAt', desc: true }]
      }).sort
    ).toBeUndefined()
    expect(toOrdersPageParams({ ...base, sorting: [] }).sort).toBeUndefined()
    expect(toOrdersPageParams(base).sort).toBeUndefined()
  })

  it('descarta status inválido', () => {
    expect(
      toOrdersPageParams({
        ...base,
        columnFilters: [{ id: 'status', value: ['HACK'] }]
      }).status
    ).toBeUndefined()
  })
})

describe('duração até o primeiro contato', () => {
  it.each([
    [null, '—'],
    [undefined, '—'],
    [20, '< 1 min'],
    [90, '2 min'],
    [3600, '1 h'],
    [5400, '1 h 30 min'],
    [86400, '1 d'],
    [90000, '1 d 1 h']
  ])('%j → %s', (input, expected) => {
    expect(formatDuration(input)).toBe(expected)
  })
})

describe('atualização otimista do cache', () => {
  const page = (status: string) => ({
    status: 200,
    data: {
      total: 2,
      page: 1,
      limit: 20,
      items: [
        { id: 'a', status },
        { id: 'b', status: 'NEW' }
      ]
    }
  })

  it('troca só o status do order alvo, sem mutar o original', () => {
    const old = page('NEW')
    const next = patchOrderStatusInCache(old, 'a', 'CONTACTED') as ReturnType<
      typeof page
    >
    expect(next.data.items[0].status).toBe('CONTACTED')
    expect(next.data.items[1].status).toBe('NEW')
    expect(old.data.items[0].status).toBe('NEW')
  })

  it('devolve o mesmo valor quando não há dados ou formato desconhecido', () => {
    expect(patchOrderStatusInCache(undefined, 'a', 'CONFIRMED')).toBeUndefined()
    const odd = { foo: 1 }
    expect(patchOrderStatusInCache(odd, 'a', 'CONFIRMED')).toBe(odd)
  })
})

describe('distância e atribuição', () => {
  it('formata km com uma casa e vírgula; nulo vira traço', () => {
    expect(formatDistanceKm(12.4, 'pt-BR')).toBe('12,4 km')
    expect(formatDistanceKm(12.4, 'en')).toBe('12.4 km')
    expect(formatDistanceKm(0, 'pt-BR')).toBe('0 km')
    expect(formatDistanceKm(null, 'pt-BR')).toBe('—')
    expect(formatDistanceKm(undefined, 'pt-BR')).toBe('—')
    expect(formatDistanceKm(Number.NaN, 'pt-BR')).toBe('—')
  })
})

describe('scaleRuleDiscounts', () => {
  it('sem retirada devolve os valores das regras', () => {
    expect(
      scaleRuleDiscounts([{ discount: '5.00' }, { discount: '3.00' }], 800, 800)
    ).toEqual([500, 300])
  })
  it('retirada rateia o que fica e a soma bate com o total', () => {
    expect(
      scaleRuleDiscounts([{ discount: '5.00' }, { discount: '3.00' }], 800, 400)
    ).toEqual([250, 150])
    const three = scaleRuleDiscounts(
      [{ discount: '1.00' }, { discount: '1.00' }, { discount: '1.00' }],
      300,
      200
    )
    expect(three.reduce((a, b) => a + b, 0)).toBe(200)
  })
  it('sem desconto ou tudo retirado', () => {
    expect(scaleRuleDiscounts([{ discount: '0.00' }], 0, 0)).toEqual([0])
    expect(scaleRuleDiscounts([{ discount: '5.00' }], 500, 0)).toEqual([0])
  })
})
