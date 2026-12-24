import Keyv from 'keyv'

/** Map com teto: a biblioteca de cache não limita o número de entradas. */
class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly max: number) {
    super()
  }

  override set(key: K, value: V): this {
    if (!this.has(key) && this.size >= this.max) {
      this.delete(this.keys().next().value as K)
    }
    return super.set(key, value)
  }
}

export const boundedCacheStore = (max: number): Keyv =>
  new Keyv({ store: new BoundedMap(max) })
