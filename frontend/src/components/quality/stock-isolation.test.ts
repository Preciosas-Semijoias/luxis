import { describe, expect, it } from 'vitest'
import { computeAttentionCounts } from '@/components/dashboard/attention'
import {
  modelsMetricsFromSummary,
  stockMetrics,
  stockMetricsFromSummary
} from '@/lib/kpi/metrics'

// Caracterização: reservada, com o fornecedor e perdida nunca entram em
// "em estoque", "com revendedoras" nem "vendidas" (Review Focus 6).
const OUT = ['QUARANTINE', 'AT_SUPPLIER', 'LOST'] as const

describe('KPIs e atenção ignoram os estados de qualidade', () => {
  it('stockMetrics só conta IN_STOCK, ASSIGNED e SOLD', () => {
    const products = [
      { status: 'IN_STOCK', modelId: 'm', salePrice: '10', unitCost: '4' },
      ...OUT.map((status) => ({
        status,
        modelId: 'm',
        salePrice: '999',
        unitCost: '999'
      }))
    ]
    const metrics = stockMetrics(products as never)
    expect(metrics).toMatchObject({
      inStock: 1,
      stockValue: 10,
      stockCost: 4,
      assigned: 0,
      sold: 0
    })
  })

  it('o resumo agregado no banco também ignora', () => {
    const rows = [
      {
        modelId: 'm',
        status: 'IN_STOCK',
        count: 2,
        totalCost: '8',
        totalSalePrice: '20'
      },
      ...OUT.map((status) => ({
        modelId: 'm',
        status,
        count: 7,
        totalCost: '700',
        totalSalePrice: '900'
      }))
    ]
    expect(stockMetricsFromSummary(rows)).toMatchObject({
      inStock: 2,
      stockValue: 20,
      stockCost: 8,
      assigned: 0,
      sold: 0
    })
  })

  it('modelo só com peça reservada continua sem estoque (repor)', () => {
    const result = modelsMetricsFromSummary(
      [
        { id: 'm', name: 'Modelo', suggestedPrice: '10', categoryId: 'c' }
      ] as never,
      [
        {
          modelId: 'm',
          status: 'QUARANTINE',
          count: 3,
          totalCost: '1',
          totalSalePrice: '1'
        }
      ],
      []
    )
    expect(result.outOfStock.map((m) => m.id)).toEqual(['m'])
  })

  it('contadores de atenção do admin ignoram peças fora do estoque', () => {
    const counts = computeAttentionCounts(
      {
        products: [
          { id: '1', status: 'IN_STOCK' },
          { id: '2', status: 'ASSIGNED' },
          ...OUT.map((status, i) => ({ id: `x${i}`, status }))
        ]
      },
      { area: 'admin' }
    )
    expect(counts.productsInStock).toBe(1)
    expect(counts.productsWithResellers).toBe(1)
  })
})
