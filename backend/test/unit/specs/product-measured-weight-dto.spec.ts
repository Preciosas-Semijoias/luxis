import { randomUUID } from 'crypto'
import { ProductResponseMapper } from '@/modules/product/application/mappers/product-response.mapper'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { SerialNumber } from '@/modules/product/domain/value-objects/serial-number.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'

const product = () =>
  new Product(
    randomUUID(),
    new SerialNumber('0424A-BR-BAB-001'),
    randomUUID(),
    randomUUID(),
    new Currency('10.00'),
    new Currency('30.00')
  )

describe('Peso próprio da peça no DTO de peça', () => {
  it('o Product de domínio não tem o campo', () => {
    expect('measuredWeightG' in product()).toBe(false)
  })
  it('staff recebe measuredWeightG vindo do leitor (null quando não há)', () => {
    const p = product()
    const w = new Map<string, string | null>([[p.id, '2.350']])
    expect(ProductResponseMapper.toDtoList([p], w)[0].measuredWeightG).toBe(
      '2.350'
    )
    expect(
      ProductResponseMapper.toDtoList([p], new Map())[0].measuredWeightG
    ).toBeNull()
  })
  it('sem o mapa (revendedora) o campo nem existe', () => {
    const dto = ProductResponseMapper.toDto(product())
    expect('measuredWeightG' in dto).toBe(false)
  })
})
