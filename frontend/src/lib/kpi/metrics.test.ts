import { describe, expect, it } from 'vitest'
import type { ProductSummaryRow } from '@/lib/kpi/metrics'
import {
  amount,
  batchesMetrics,
  byCategory,
  byModel,
  compare,
  customersMetrics,
  modelsMetrics,
  monthlySeries,
  monthWindows,
  piecesSold,
  returnsMetrics,
  revenueByReseller,
  type SaleLike,
  saleOutstanding,
  salesMetrics,
  shipmentsMetrics,
  stockMetrics,
  stockMetricsFromSummary,
  stockByCategoryFromSummary,
  modelsMetricsFromSummary,
  modelCountsFromSummary,
  suppliersMetrics,
  text,
  toDate,
  transfersMetrics
} from '@/lib/kpi/metrics'

// 15/12/2026 às 12h (hora local): meio do mês, comparação até o dia 15.
const NOW = new Date(2026, 11, 15, 12)

const sale = (overrides: Partial<SaleLike>): SaleLike => ({
  id: Math.random().toString(36).slice(2),
  customerId: 'c1',
  customerName: 'Ana',
  resellerId: 'r1',
  resellerName: 'Marina',
  saleDate: '2026-12-10',
  totalAmount: '100.00',
  status: 'CONFIRMED',
  numberInstallments: 1,
  installmentsPaid: 1,
  ...overrides
})

describe('leitura de valores da API', () => {
  it('aceita número cru, texto e value object', () => {
    expect(amount('12.50')).toBe(12.5)
    expect(amount({ value: '3.10' })).toBe(3.1)
    expect(amount(undefined)).toBe(0)
    expect(amount('abc')).toBe(0)
    expect(text({ value: 'Anel' })).toBe('Anel')
    expect(text(null)).toBe('')
  })

  it('lê "yyyy-MM-dd" como dia local (não volta um dia no Brasil)', () => {
    const date = toDate('2026-12-01')
    expect(date.getDate()).toBe(1)
    expect(date.getMonth()).toBe(11)
  })
})

describe('janelas e comparação', () => {
  it('compara o mês corrente com o mesmo trecho do mês anterior', () => {
    const { current, previous } = monthWindows(NOW)
    expect(current.start).toEqual(new Date(2026, 11, 1))
    expect(previous.start).toEqual(new Date(2026, 10, 1))
    expect(previous.end).toEqual(new Date(2026, 10, 15, 12))
  })

  it('não passa do fim do mês anterior (31 de março x fevereiro)', () => {
    const { previous } = monthWindows(new Date(2026, 2, 31, 10))
    expect(previous.end.getMonth()).toBe(1)
  })

  it('tendência: alta, baixa, estável e "novo"', () => {
    expect(compare(120, 100)).toEqual({ trend: 'up', ratio: 0.2 })
    expect(compare(80, 100).trend).toBe('down')
    expect(compare(100.2, 100).trend).toBe('neutral')
    expect(compare(5, 0)).toEqual({ trend: 'up', isNew: true })
    expect(compare(0, 0)).toEqual({ trend: 'neutral' })
  })

  it('série mensal: 6 meses, preenchendo com zero', () => {
    const series = monthlySeries(
      [
        { date: '2026-12-02', value: 2 },
        { date: '2026-12-09', value: 3 },
        { date: '2026-10-20', value: 1 },
        { date: '2025-01-01', value: 99 }
      ],
      NOW
    )
    expect(series).toHaveLength(6)
    expect(series[0].month).toEqual(new Date(2026, 6, 1))
    expect(series.map((p) => p.value)).toEqual([0, 0, 0, 1, 0, 5])
  })
})

describe('vendas', () => {
  it('saldo a receber = parcelas que faltam', () => {
    expect(
      saleOutstanding(
        sale({
          status: 'INSTALLMENTS_PENDING',
          totalAmount: '300.00',
          numberInstallments: 3,
          installmentsPaid: 1
        })
      )
    ).toBeCloseTo(200)
    expect(saleOutstanding(sale({ status: 'CONFIRMED' }))).toBe(0)
  })

  it('faturamento e ticket ignoram pendentes e canceladas', () => {
    const m = salesMetrics(
      [
        sale({ totalAmount: '100.00' }),
        sale({ totalAmount: '300.00', saleDate: '2026-12-14' }),
        sale({ totalAmount: '999.00', status: 'PENDING' }),
        sale({ totalAmount: '999.00', status: 'CANCELLED' }),
        sale({ totalAmount: '200.00', saleDate: '2026-11-10' }),
        // depois do dia 15 de novembro: fora da comparação
        sale({ totalAmount: '500.00', saleDate: '2026-11-25' })
      ],
      NOW
    )
    expect(m.revenue).toBe(400)
    expect(m.salesCount).toBe(2)
    expect(m.ticket).toBe(200)
    expect(m.revenueComparison).toEqual({ trend: 'up', ratio: 1 })
    expect(m.ticketComparison.trend).toBe('neutral')
    expect(m.toConfirmCount).toBe(1)
    expect(m.toConfirmValue).toBe(999)
    expect(m.revenueSeries.at(-1)?.value).toBe(400)
    expect(m.revenueSeries.at(-2)?.value).toBe(700)
  })

  it('a receber e atrasadas', () => {
    const m = salesMetrics(
      [
        sale({
          status: 'INSTALLMENTS_PENDING',
          totalAmount: '200.00',
          numberInstallments: 2,
          installmentsPaid: 1
        }),
        sale({
          status: 'INSTALLMENTS_OVERDUE',
          totalAmount: '400.00',
          numberInstallments: 4,
          installmentsPaid: 0,
          customerName: 'Bia'
        })
      ],
      NOW
    )
    expect(m.receivable).toBe(500)
    expect(m.receivableCount).toBe(2)
    expect(m.overdue).toBe(400)
    expect(m.overdueCount).toBe(1)
    expect(m.overdueList[0].sale.customerName).toBe('Bia')
  })

  it('peças vendidas no mês contam os produtos das vendas que valem', () => {
    const m = piecesSold(
      [
        sale({ products: [1, 2, 3] }),
        sale({ products: [1], status: 'PENDING' }),
        sale({ products: [1], saleDate: '2026-11-05' })
      ],
      NOW
    )
    expect(m.value).toBe(3)
    expect(m.comparison).toEqual({ trend: 'up', ratio: 2 })
  })

  it('ranking de faturamento por revendedora no mês', () => {
    const ranking = revenueByReseller(
      [
        sale({ resellerId: 'a', resellerName: 'A', totalAmount: '50' }),
        sale({ resellerId: 'b', resellerName: 'B', totalAmount: '80' }),
        sale({ resellerId: 'a', resellerName: 'A', totalAmount: '40' }),
        sale({ resellerId: 'b', totalAmount: '500', saleDate: '2026-10-01' })
      ],
      NOW
    )
    expect(ranking.map((r) => [r.id, r.value, r.count])).toEqual([
      ['a', 90, 2],
      ['b', 80, 1]
    ])
  })
})

describe('produtos e estoque', () => {
  const products = [
    {
      id: '1',
      modelId: 'm1',
      status: 'IN_STOCK',
      salePrice: { value: '100' },
      unitCost: { value: '40' }
    },
    {
      id: '2',
      modelId: 'm1',
      status: 'IN_STOCK',
      salePrice: { value: '100' },
      unitCost: { value: '40' }
    },
    {
      id: '3',
      modelId: 'm2',
      status: 'ASSIGNED',
      salePrice: '80',
      unitCost: '30'
    },
    { id: '4', modelId: 'm2', status: 'SOLD', salePrice: '80', unitCost: '30' }
  ]
  const models = [
    {
      id: 'm1',
      name: { value: 'Anel' },
      categoryId: 'c1',
      suggestedPrice: { value: '100' }
    },
    {
      id: 'm2',
      name: { value: 'Colar' },
      categoryId: 'c2',
      suggestedPrice: { value: '80' }
    },
    {
      id: 'm3',
      name: { value: 'Brinco' },
      categoryId: 'c2',
      suggestedPrice: { value: '60' }
    }
  ]
  const categories = [
    { id: 'c1', name: { value: 'Anéis' } },
    { id: 'c2', name: { value: 'Colares' } }
  ]

  it('estoque, valor, margem e situação', () => {
    expect(stockMetrics(products)).toEqual({
      inStock: 2,
      stockValue: 200,
      stockCost: 80,
      margin: 0.6,
      assigned: 1,
      assignedValue: 80,
      sold: 1
    })
  })

  it('agrupa por categoria e por modelo', () => {
    expect(
      byCategory(products, models, categories).map((r) => [r.label, r.value])
    ).toEqual([
      ['Anéis', 2],
      ['Colares', 2]
    ])
    expect(byModel(products, models)[0]).toEqual({
      id: 'm1',
      label: 'Anel',
      count: 2,
      value: 200
    })
  })

  it('modelos sem estoque, os mais vendidos primeiro', () => {
    const m = modelsMetrics(models, products, categories)
    expect(m.total).toBe(3)
    expect(m.categories).toBe(2)
    expect(m.averagePrice).toBe(80)
    expect(m.outOfStock.map((o) => [o.label, o.sold])).toEqual([
      ['Colar', 1],
      ['Brinco', 0]
    ])
  })
})

describe('resumo de produtos (agregado no banco)', () => {
  const products = [
    {
      id: 'p1',
      modelId: 'm1',
      status: 'IN_STOCK',
      salePrice: '100',
      unitCost: '40'
    },
    {
      id: 'p2',
      modelId: 'm1',
      status: 'IN_STOCK',
      salePrice: '100',
      unitCost: '40'
    },
    {
      id: 'p3',
      modelId: 'm2',
      status: 'ASSIGNED',
      salePrice: '80',
      unitCost: '30'
    },
    {
      id: 'p4',
      modelId: 'm2',
      status: 'SOLD',
      salePrice: '80',
      unitCost: '30'
    },
    {
      id: 'p5',
      modelId: 'm4',
      status: 'IN_STOCK',
      salePrice: '10',
      unitCost: '5'
    }
  ]
  const models = [
    {
      id: 'm1',
      name: { value: 'Anel' },
      categoryId: 'c1',
      suggestedPrice: { value: '100' }
    },
    {
      id: 'm2',
      name: { value: 'Colar' },
      categoryId: 'c2',
      suggestedPrice: { value: '80' }
    },
    {
      id: 'm3',
      name: { value: 'Brinco' },
      categoryId: 'c2',
      suggestedPrice: { value: '60' }
    },
    {
      id: 'm4',
      name: { value: 'Pulseira' },
      categoryId: 'c2',
      suggestedPrice: { value: '10' }
    }
  ]
  const categories = [
    { id: 'c1', name: { value: 'Anéis' } },
    { id: 'c2', name: { value: 'Colares' } }
  ]
  // O que o banco devolve: uma linha por modelo e status.
  const rows = [
    {
      modelId: 'm1',
      status: 'IN_STOCK',
      count: 2,
      totalCost: '80.00',
      totalSalePrice: '200.00'
    },
    {
      modelId: 'm2',
      status: 'ASSIGNED',
      count: 1,
      totalCost: '30.00',
      totalSalePrice: '80.00'
    },
    {
      modelId: 'm2',
      status: 'SOLD',
      count: 1,
      totalCost: '30.00',
      totalSalePrice: '80.00'
    },
    {
      modelId: 'm4',
      status: 'IN_STOCK',
      count: 1,
      totalCost: '5.00',
      totalSalePrice: '10.00'
    }
  ]

  it('estoque: mesmo resultado que somar peça por peça', () => {
    expect(stockMetricsFromSummary(rows)).toEqual(stockMetrics(products))
  })

  it('categorias do estoque: mesmo resultado que agrupar as peças', () => {
    const fromProducts = byCategory(
      products.filter((p) => p.status === 'IN_STOCK'),
      models,
      categories
    ).map((r) => [r.label, r.value])
    expect(
      stockByCategoryFromSummary(rows, models, categories).map((r) => [
        r.label,
        r.value
      ])
    ).toEqual(fromProducts)
  })

  it('modelos sem estoque: mesmo resultado que a lista de peças', () => {
    expect(modelsMetricsFromSummary(models, rows, categories)).toEqual(
      modelsMetrics(models, products, categories)
    )
  })

  it('contagens por modelo (total, estoque, em mãos, vendidas, custo em estoque)', () => {
    const counts = modelCountsFromSummary(rows)
    expect(counts.get('m1')).toEqual({
      total: 2,
      inStock: 2,
      assigned: 0,
      sold: 0,
      stockCost: 80
    })
    expect(counts.get('m2')).toEqual({
      total: 2,
      inStock: 0,
      assigned: 1,
      sold: 1,
      stockCost: 0
    })
    expect(counts.get('m3')).toBeUndefined()
  })

  it('"Peças" do modelo = peças vivas: reservadas e no fornecedor contam, perdidas não (troca não infla o total)', () => {
    const row = (status: string, count: number, totalCost = 0) =>
      ({
        modelId: 'mq',
        status,
        count,
        totalCost,
        totalSalePrice: 0
      }) as ProductSummaryRow
    // Antes da troca: 5 em estoque. Troca: a original vira LOST e nasce 1 nova em estoque.
    const before = modelCountsFromSummary([row('IN_STOCK', 5, 100)])
    const afterExchange = modelCountsFromSummary([
      row('IN_STOCK', 5, 100),
      row('LOST', 1)
    ])
    expect(afterExchange.get('mq')?.total).toBe(before.get('mq')?.total)
    // Reserva e envio ao fornecedor: a peça continua sendo nossa
    const reserved = modelCountsFromSummary([
      row('IN_STOCK', 3, 60),
      row('QUARANTINE', 1),
      row('AT_SUPPLIER', 1)
    ])
    expect(reserved.get('mq')).toEqual({
      total: 5,
      inStock: 3,
      assigned: 0,
      sold: 0,
      stockCost: 60
    })
    // Só perdidas: o modelo fica com 0 peças (a entrada existe, vazia)
    expect(modelCountsFromSummary([row('LOST', 2)]).get('mq')?.total).toBe(0)
  })

  it('sem peças nenhum número quebra', () => {
    expect(stockMetricsFromSummary([])).toEqual(stockMetrics([]))
  })
})

describe('lotes e fornecedores', () => {
  const batches = [
    {
      id: 'b1',
      arrivalDate: '2026-12-05T12:00:00.000Z',
      supplierId: 's1',
      supplierName: 'Ouro',
      totalItems: 10,
      totalCost: { value: '500' }
    },
    {
      id: 'b2',
      arrivalDate: '2026-11-03T12:00:00.000Z',
      supplierId: 's2',
      supplierName: 'Prata',
      totalItems: 5,
      totalCost: { value: '100' }
    },
    {
      id: 'b3',
      arrivalDate: '2026-06-01T12:00:00.000Z',
      supplierId: 's2',
      supplierName: 'Prata',
      totalItems: 5,
      totalCost: { value: '400' }
    }
  ]

  it('peças e custo do mês, custo médio e último lote', () => {
    const m = batchesMetrics(batches, NOW)
    expect(m.piecesThisMonth).toBe(10)
    expect(m.piecesComparison).toEqual({ trend: 'up', ratio: 1 })
    expect(m.costThisMonth).toBe(500)
    expect(m.averageUnitCost).toBe(50)
    expect(m.lastBatch?.id).toBe('b1')
    expect(m.piecesSeries.map((p) => p.value)).toEqual([0, 0, 0, 0, 5, 10])
  })

  it('fornecedores ativos (90 dias) e ranking de compras', () => {
    const m = suppliersMetrics(
      [{ id: 's1' }, { id: 's2' }, { id: 's3' }],
      batches,
      NOW
    )
    expect(m.total).toBe(3)
    expect(m.active).toBe(2)
    expect(m.totalCost).toBe(1000)
    expect(m.ranking.map((r) => [r.id, r.value, r.pieces])).toEqual([
      ['s2', 500, 10],
      ['s1', 500, 10]
    ])
  })
})

describe('romaneios, devoluções e transferências', () => {
  it('romaneios por situação e peças do mês', () => {
    const p = { salePrice: { value: '50' } }
    const m = shipmentsMetrics(
      [
        {
          id: '1',
          createdAt: '2026-12-02T12:00:00Z',
          status: 'PENDING',
          products: [p, p]
        },
        {
          id: '2',
          createdAt: '2026-12-03T12:00:00Z',
          status: 'APPROVED',
          products: [p]
        },
        {
          id: '3',
          createdAt: '2026-12-04T12:00:00Z',
          status: 'DELIVERED',
          products: [p]
        },
        {
          id: '4',
          createdAt: '2026-12-04T12:00:00Z',
          status: 'CANCELLED',
          products: [p]
        },
        {
          id: '5',
          createdAt: '2026-11-04T12:00:00Z',
          status: 'DELIVERED',
          products: [p, p]
        }
      ],
      NOW
    )
    expect(m.pending).toBe(1)
    expect(m.pendingPieces).toBe(2)
    expect(m.approved).toBe(1)
    expect(m.deliveredThisMonth).toBe(1)
    expect(m.openValue).toBe(150)
    expect(m.piecesThisMonth).toBe(4)
    expect(m.piecesComparison).toEqual({ trend: 'up', ratio: 1 })
  })

  it('devoluções pendentes e aprovadas', () => {
    const m = returnsMetrics(
      [
        {
          id: '1',
          createdAt: '2026-12-01T12:00:00Z',
          status: 'PENDING',
          products: [{}, {}]
        },
        {
          id: '2',
          createdAt: '2026-12-02T12:00:00Z',
          status: 'APPROVED',
          products: [{}]
        },
        {
          id: '3',
          createdAt: '2026-12-02T12:00:00Z',
          status: 'CANCELLED',
          products: [{}]
        }
      ],
      NOW
    )
    expect(m.pending).toBe(1)
    expect(m.pendingPieces).toBe(2)
    expect(m.approved).toBe(1)
    expect(m.piecesThisMonth).toBe(3)
    expect(m.piecesComparison).toEqual({ trend: 'up', isNew: true })
  })

  it('transferências finalizadas, recebidas e enviadas', () => {
    const base = {
      products: [{ status: 'DONE', salePrice: '100' }],
      fromResellerId: 'me',
      toResellerId: 'x'
    }
    const m = transfersMetrics(
      [
        { id: '1', transferDate: '2026-12-08', status: 'FINISHED', ...base },
        {
          id: '2',
          transferDate: '2026-12-09',
          status: 'FINISHED',
          ...base,
          fromResellerId: 'x',
          toResellerId: 'me'
        },
        { id: '3', transferDate: '2026-12-09', status: 'PENDING', ...base },
        { id: '4', transferDate: '2026-11-09', status: 'FINISHED', ...base }
      ],
      NOW,
      'me'
    )
    expect(m.finishedThisMonth).toBe(2)
    expect(m.valueThisMonth).toBe(200)
    expect(m.pending).toBe(1)
    expect(m.received).toBe(1)
    expect(m.sent).toBe(2)
    expect(m.finishedSeries.at(-1)?.value).toBe(2)
  })
})

describe('usuárias e clientes', () => {
  it('clientes novas, recorrentes, compradoras e sem compra', () => {
    const customers = [
      { id: 'a', name: { value: 'Ana' } },
      { id: 'b', name: { value: 'Bia' } },
      { id: 'c', name: { value: 'Cris' } }
    ]
    const m = customersMetrics(
      customers,
      [
        sale({ customerId: 'a', saleDate: '2026-12-02' }),
        sale({ customerId: 'a', saleDate: '2026-08-02', totalAmount: '50' }),
        sale({ customerId: 'b', saleDate: '2026-12-03' }),
        sale({ customerId: 'c', saleDate: '2026-12-03', status: 'CANCELLED' })
      ],
      NOW
    )
    expect(m.total).toBe(3)
    expect(m.buyersThisMonth).toBe(2)
    expect(m.newThisMonth).toBe(1)
    expect(m.recurring).toBe(1)
    expect(m.inactive.map((c) => c.id)).toEqual(['c'])
    expect(m.buyersSeries.at(-1)?.value).toBe(2)
    expect(m.buyersSeries.at(-5)?.value).toBe(1)
  })

  it('transferência parcial: o valor só soma peças feitas', () => {
    const m = transfersMetrics(
      [
        {
          id: '1',
          transferDate: '2026-12-08',
          status: 'FINISHED',
          fromResellerId: 'a',
          toResellerId: 'b',
          products: [
            { status: 'DONE', salePrice: '100' },
            { status: 'REJECTED', salePrice: '70' }
          ]
        },
        {
          id: '2',
          transferDate: '2026-12-09',
          status: 'PARTIALLY_ACCEPTED',
          fromResellerId: 'a',
          toResellerId: 'b',
          products: [{ status: 'ACCEPTED', salePrice: '50' }]
        }
      ],
      NOW
    )
    expect(m.finishedThisMonth).toBe(1)
    expect(m.valueThisMonth).toBe(100)
    expect(m.approved).toBe(1)
  })

  it('devoluções: peças recusadas ou canceladas não contam e recusada inteira sai', () => {
    const m = returnsMetrics(
      [
        {
          id: '1',
          createdAt: '2026-12-01T12:00:00Z',
          status: 'PARTIALLY_ACCEPTED',
          products: [
            { status: 'ACCEPTED' },
            { status: 'REJECTED' },
            { status: 'CANCELLED' }
          ]
        },
        {
          id: '2',
          createdAt: '2026-12-02T12:00:00Z',
          status: 'REJECTED',
          products: [{ status: 'REJECTED' }]
        }
      ],
      NOW
    )
    expect(m.piecesThisMonth).toBe(1)
    expect(m.approved).toBe(1)
  })
})
