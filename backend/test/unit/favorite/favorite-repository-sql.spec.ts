import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

/** O instante de "já publicada" vai como parâmetro (Date), não como now() do SQL. */
describe('FavoriteTypeOrmRepository: instante como parâmetro', () => {
  const make = () => {
    const calls: { sql: string; params: unknown[] }[] = []
    const tx = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params })
        // A conta existe (hasAccount); o resto volta vazio.
        return sql.includes('cognito_sub IS NOT NULL')
          ? [{ '?column?': 1 }]
          : []
      })
    }
    const ds = {
      transaction: async (cb: (t: typeof tx) => Promise<void>) => cb(tx),
      query: jest.fn(async () => [])
    }
    return { repo: new FavoriteTypeOrmRepository(ds as never), calls }
  }

  const favoritableCalls = (calls: { sql: string; params: unknown[] }[]) =>
    calls.filter((c) => c.sql.includes('published_at'))

  it('add (modelId) usa :now como Date', async () => {
    const { repo, calls } = make()
    await repo.add('c1' as never, 'slug')
    const q = favoritableCalls(calls)
    expect(q).toHaveLength(1)
    expect(q[0].sql).not.toMatch(/published_at <= now\(\)/)
    expect(q[0].params.some((p) => p instanceof Date)).toBe(true)
  })

  it('merge usa :now como Date', async () => {
    const { repo, calls } = make()
    await repo.merge('c1' as never, ['a'])
    const q = favoritableCalls(calls)
    expect(q).toHaveLength(1)
    expect(q[0].sql).not.toMatch(/published_at <= now\(\)/)
    expect(q[0].params.some((p) => p instanceof Date)).toBe(true)
  })
})
