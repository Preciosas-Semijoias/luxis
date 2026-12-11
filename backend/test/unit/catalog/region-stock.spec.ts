import { NotFoundException } from '@nestjs/common'
import { GetRegionStockUseCase } from '@/modules/catalog/application/use-cases/get-region-stock.use-case'
import { makeCustomer } from '../order/order-fixtures'

describe('GetRegionStockUseCase', () => {
  const MODEL_ID = 'model-1'
  const item = { modelId: MODEL_ID, slug: 'brinco' }
  let customer: ReturnType<typeof makeCustomer> | null
  const regionStock = jest.fn().mockResolvedValue(7)
  const catalog = {
    findBySlug: jest.fn(async (slug: string) =>
      slug === 'brinco' ? item : null
    ),
    regionStock
  }
  const customers = { findByCognitoSub: jest.fn(async () => customer) }
  const settings = { get: jest.fn(async () => ({ radiusKm: 30 })) }
  const useCase = new GetRegionStockUseCase(
    customers as never,
    settings as never,
    catalog as never
  )
  const principal = { sub: 'sub-1', email: 'c@example.com' }

  beforeEach(() => {
    customer = makeCustomer()
    jest.clearAllMocks()
    regionStock.mockResolvedValue(7)
  })

  it('soma do modelo dentro do raio das configurações, só { units }', async () => {
    const out = await useCase.execute(principal, 'brinco')
    expect(out).toEqual({ units: 7 })
    expect(regionStock).toHaveBeenCalledWith(
      MODEL_ID,
      { lat: -23.55, lng: -46.63 },
      30
    )
  })

  it('sem coordenadas: units 0 e nem consulta o estoque', async () => {
    customer = makeCustomer({ lat: null, lng: null })
    expect(await useCase.execute(principal, 'brinco')).toEqual({ units: 0 })
    expect(regionStock).not.toHaveBeenCalled()
  })

  it('cliente sem cadastro: units 0', async () => {
    customer = null
    expect(await useCase.execute(principal, 'brinco')).toEqual({ units: 0 })
  })

  it('peça inexistente ou fora do catálogo: 404', async () => {
    await expect(useCase.execute(principal, 'nada')).rejects.toThrow(
      NotFoundException
    )
  })
})
