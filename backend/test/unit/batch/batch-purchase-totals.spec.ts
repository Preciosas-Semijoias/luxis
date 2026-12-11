import { GetAllBatchUseCase } from '@/modules/batch/application/use-cases/get-all-batch.use-case'
import { GetOneBatchUseCase } from '@/modules/batch/application/use-cases/get-one-batch.use-case'
import { Currency } from '@/shared/common/value-object/currency.vo'

const product = (id: string, cost: string) => ({
  id,
  serialNumber: { getValue: () => `S-${id}` },
  modelId: 'm1',
  batchId: 'b1',
  unitCost: new Currency(cost),
  salePrice: new Currency('30.00'),
  status: 'IN_STOCK'
})
const products = [
  product('p1', '10.00'),
  product('p2', '10.00'),
  product('p3', '10.00')
]
const batch = { id: 'b1', arrivalDate: new Date(), supplierId: 's1' }
const models = [{ id: 'm1', name: { getValue: () => 'Brinco' } }]
const supplier = { id: 's1', name: { getValue: () => 'Atelier' } }

describe('totais de compra do lote com peças nascidas de troca', () => {
  const productRepository = {
    findByBatchIds: jest.fn().mockResolvedValue(products),
    findByBatchId: jest.fn().mockResolvedValue(products),
    // p3 nasceu de uma troca com o fornecedor
    findExchangeBornIds: jest.fn().mockResolvedValue(new Set(['p3']))
  }
  const batchRepository = {
    findAll: jest.fn().mockResolvedValue([batch]),
    findById: jest.fn().mockResolvedValue(batch)
  }
  const supplierRepository = {
    findManyByIds: jest.fn().mockResolvedValue([supplier]),
    findById: jest.fn().mockResolvedValue(supplier)
  }
  const measuredWeights = {
    byIds: jest.fn().mockResolvedValue(new Map([['p1', '2.500']]))
  }
  const modelRepository = { findManyByIds: jest.fn().mockResolvedValue(models) }

  it('lista: totalItems e totalCost ignoram a peça de troca, que segue na lista de itens', async () => {
    const useCase = new GetAllBatchUseCase(
      batchRepository as never,
      productRepository as never,
      supplierRepository as never,
      modelRepository as never,
      measuredWeights as never
    )
    const [dto] = await useCase.execute()
    expect(dto.totalItems).toBe(2)
    expect(dto.totalCost.getValue()).toBe('20.00')
    expect(dto.items).toHaveLength(3)
    // totalItems (2) < items (3): a lista diz qual peça é a de troca
    expect(dto.items.filter((i) => i.exchangeBorn).map((i) => i.id)).toEqual([
      'p3'
    ])
  })

  it('detalhe: idem', async () => {
    const useCase = new GetOneBatchUseCase(
      batchRepository as never,
      productRepository as never,
      supplierRepository as never,
      modelRepository as never,
      measuredWeights as never
    )
    const dto = await useCase.execute('b1' as never)
    expect(dto.totalItems).toBe(2)
    expect(dto.totalCost.getValue()).toBe('20.00')
    expect(dto.items).toHaveLength(3)
  })

  it('detalhe: marca exchangeBorn só na peça de troca', async () => {
    const useCase = new GetOneBatchUseCase(
      batchRepository as never,
      productRepository as never,
      supplierRepository as never,
      modelRepository as never,
      measuredWeights as never
    )
    const dto = await useCase.execute('b1' as never)
    expect(dto.items.map((i) => [i.id, i.exchangeBorn])).toEqual([
      ['p1', false],
      ['p2', false],
      ['p3', true]
    ])
  })

  it('detalhe e lista: measuredWeightG só nas peças com peso próprio (staff)', async () => {
    const one = new GetOneBatchUseCase(
      batchRepository as never,
      productRepository as never,
      supplierRepository as never,
      modelRepository as never,
      measuredWeights as never
    )
    const dto = await one.execute('b1' as never)
    expect(dto.items.map((i) => [i.id, i.measuredWeightG ?? null])).toEqual([
      ['p1', '2.500'],
      ['p2', null],
      ['p3', null]
    ])
    const all = new GetAllBatchUseCase(
      batchRepository as never,
      productRepository as never,
      supplierRepository as never,
      modelRepository as never,
      measuredWeights as never
    )
    const [list] = await all.execute()
    expect(list.items.find((i) => String(i.id) === 'p1')?.measuredWeightG).toBe(
      '2.500'
    )
  })
})
