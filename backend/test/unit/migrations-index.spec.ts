import { readdirSync } from 'fs'
import { join } from 'path'
import { migrations } from '@/shared/infra/database/migrations'

describe('índice de migrações', () => {
  it('registra todo arquivo de migração (senão ele nunca roda)', () => {
    const dir = join(__dirname, '../../src/shared/infra/database/migrations')
    const files = readdirSync(dir).filter((f) => /^\d{13}-.+\.ts$/.test(f))
    const registered = new Set(
      migrations.map((m) => (m as { name: string }).name)
    )
    const missing = files.filter((f) => {
      const ts = f.slice(0, 13)
      return ![...registered].some((n) => n.endsWith(ts))
    })
    expect(missing).toEqual([])
  })
})
