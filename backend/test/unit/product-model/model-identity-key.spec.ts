import { modelIdentityKey } from '@/modules/product-model/domain/model-identity-key'

describe('modelIdentityKey', () => {
  it('ignora caixa, acentos e espaços (pontas e repetidos)', () => {
    expect(modelIdentityKey('  Anel   Solitário ')).toBe('anel solitario')
    expect(modelIdentityKey('ANEL SOLITARIO')).toBe('anel solitario')
  })
  it('nomes diferentes geram chaves diferentes', () => {
    expect(modelIdentityKey('Brinco Pérola')).not.toBe(
      modelIdentityKey('Brinco Perola x')
    )
  })
})
