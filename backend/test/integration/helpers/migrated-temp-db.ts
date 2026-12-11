import { randomUUID } from 'crypto'
import { join } from 'path'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'

/**
 * Banco Postgres temporário, já migrado, para testes de integração.
 * Ligado por PRECIOSAS_PG_TEMP_DB=1 (porta: DB_PORT, padrão 5434; no compose local, 5433).
 */
export const pgEnabled = Boolean(process.env.PRECIOSAS_PG_TEMP_DB)

const conn = {
  type: 'postgres' as const,
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5434),
  username: process.env.DB_USER ?? 'postgres',
  password: process.env.DB_PASSWORD ?? 'postgres'
}

export async function createMigratedTempDb(
  entities: unknown[]
): Promise<{ ds: DataSource; drop: () => Promise<void> }> {
  const name = `preciosas_t_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  const admin = await new DataSource({
    ...conn,
    database: 'postgres'
  }).initialize()
  await admin.query(`CREATE DATABASE "${name}"`)
  const ds = await new DataSource({
    ...conn,
    database: name,
    // A venda aponta para o pedido (FK) e o pedido para cliente/usuária/modelo:
    // com FKs entre entidades, registrar só algumas quebra o metadado. Registra
    // todas as entidades de persistência, além das pedidas.
    entities: [
      ...entities,
      join(__dirname, '../../../src/shared/infra/persistence/**/*.entity.ts')
    ] as never[],
    migrations,
    migrationsRun: false
  }).initialize()
  await ds.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`)
  await ds.runMigrations()
  return {
    ds,
    drop: async () => {
      await ds.destroy()
      await admin.query(`DROP DATABASE IF EXISTS "${name}"`)
      await admin.destroy()
    }
  }
}
