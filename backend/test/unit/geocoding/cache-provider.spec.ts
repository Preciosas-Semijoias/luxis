import { TtlCache } from '@/shared/infra/geocoding/cache'
import { resolveGeocodingProvider } from '@/shared/infra/geocoding/geocoding-provider'

describe('TtlCache', () => {
  it('expira por TTL', () => {
    let agora = 0
    const cache = new TtlCache<number>(1000, 10, () => agora)
    cache.set('a', 1)
    expect(cache.get('a')).toEqual({ value: 1 })
    agora = 1001
    expect(cache.get('a')).toBeUndefined()
  })

  it('respeita o teto descartando o mais antigo', () => {
    const cache = new TtlCache<number>(1000, 2)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('c', 3)
    expect(cache.size).toBe(2)
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('c')).toEqual({ value: 3 })
  })

  it('distingue valor null guardado de ausência', () => {
    const cache = new TtlCache<null>(1000, 2)
    cache.set('x', null)
    expect(cache.get('x')).toEqual({ value: null })
    expect(cache.get('y')).toBeUndefined()
  })
})

describe('resolveGeocodingProvider', () => {
  it('respeita o valor explícito', () => {
    expect(resolveGeocodingProvider('aws', 'development')).toBe('aws')
    // em produção `fixed` é erro (não cai em silêncio para coordenadas falsas)
    expect(() => resolveGeocodingProvider('fixed', 'production')).toThrow(
      /fixed/
    )
    expect(resolveGeocodingProvider('fixed', 'development')).toBe('fixed')
  })

  it('padrão: fixed em development/test/spec, aws em produção', () => {
    for (const env of ['development', 'test', 'spec'] as const) {
      expect(resolveGeocodingProvider(undefined, env)).toBe('fixed')
    }
    expect(resolveGeocodingProvider(undefined, 'production')).toBe('aws')
  })
})
