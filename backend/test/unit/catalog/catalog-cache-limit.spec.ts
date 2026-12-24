import { createCache } from 'cache-manager'
import { boundedCacheStore } from '@/shared/infra/cache/bounded-cache-store'

describe('cache do catálogo', () => {
  it('não passa do teto: a entrada mais antiga sai', async () => {
    const cache = createCache({ stores: [boundedCacheStore(3)] })
    for (const key of ['a', 'b', 'c', 'd', 'e'])
      await cache.set(key, key, 60_000)

    expect(await cache.get('a')).toBeUndefined()
    expect(await cache.get('b')).toBeUndefined()
    expect(await cache.get('e')).toBe('e')
  })

  it('regravar uma chave não expulsa as outras', async () => {
    const cache = createCache({ stores: [boundedCacheStore(2)] })
    await cache.set('a', 1, 60_000)
    await cache.set('b', 2, 60_000)
    await cache.set('b', 3, 60_000)

    expect(await cache.get('a')).toBe(1)
    expect(await cache.get('b')).toBe(3)
  })
})
