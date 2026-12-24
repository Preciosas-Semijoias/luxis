import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { addBatch, addModel, addSupplier } from './specs-fixture'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Migração de especificações e conferência (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([ProductTypeOrmEntity]))
  })
  afterAll(async () => drop?.())

  const fks = async (table: string) =>
    (await ds.query(
      `SELECT c.conname, c.confdeltype, t2.relname AS ref
         FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_class t2 ON t2.oid = c.confrelid
        WHERE c.contype = 'f' AND t.relname = $1`,
      [table]
    )) as { conname: string; confdeltype: string; ref: string }[]

  it('model_supplier_specs tem FKs RESTRICT e UNIQUE (model_id, supplier_id)', async () => {
    const f = await fks('model_supplier_specs')
    expect(f.map((x) => x.ref).sort()).toEqual(['product_models', 'suppliers'])
    expect(f.every((x) => x.confdeltype === 'r')).toBe(true)
    const [u] = await ds.query(
      `SELECT indexdef FROM pg_indexes WHERE tablename='model_supplier_specs' AND indexname LIKE 'UQ%'`
    )
    expect(u.indexdef).toMatch(/model_id, supplier_id/)
  })

  it('batch_item_specs tem FKs RESTRICT e UNIQUE (batch_id, model_id)', async () => {
    const f = await fks('batch_item_specs')
    expect(f.map((x) => x.ref).sort()).toEqual([
      'batches',
      'product_models',
      'suppliers'
    ])
    expect(f.every((x) => x.confdeltype === 'r')).toBe(true)
    const [u] = await ds.query(
      `SELECT indexdef FROM pg_indexes WHERE tablename='batch_item_specs' AND indexname LIKE 'UQ%'`
    )
    expect(u.indexdef).toMatch(/batch_id, model_id/)
  })

  it('weight_tolerance_pct tem padrão 5', async () => {
    const [c] = await ds.query(
      `SELECT column_default FROM information_schema.columns WHERE table_name='model_supplier_specs' AND column_name='weight_tolerance_pct'`
    )
    expect(c.column_default).toMatch(/5/)
  })

  it('OUT_OF_SPEC é aceito pela coluna reason de quality_occurrences', async () => {
    const [row] = await ds.query(
      `SELECT 'OUT_OF_SPEC'::quality_occurrences_reason_enum AS r`
    )
    expect(row.r).toBe('OUT_OF_SPEC')
  })

  it('products.measured_weight_g aceita null e valor', async () => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 10, 30, 'IN_STOCK')`,
      [id, `SN-${id.slice(0, 8)}`, randomUUID(), randomUUID()]
    )
    const get = async () =>
      (
        await ds.query(`SELECT measured_weight_g FROM products WHERE id=$1`, [
          id
        ])
      )[0].measured_weight_g
    expect(await get()).toBeNull()
    await ds.query(`UPDATE products SET measured_weight_g=9.123 WHERE id=$1`, [
      id
    ])
    expect(await get()).toBe('9.123')
  })
  it('down de conferred_at nulo: linha só pesada some, a conferida fica; up de novo funciona (M5)', async () => {
    const supplier = await addSupplier(ds, 'F')
    const model = await addModel(ds, 'M')
    const mk = async (hasData: boolean) => {
      const batch = await addBatch(ds, supplier)
      await ds.query(
        `INSERT INTO batch_item_specs (id, batch_id, model_id, supplier_id, weight_tolerance_pct,
                                       declared_base_metal, conferred_at)
         VALUES ($1, $2, $3, $4, 5, $5, $6)`,
        [
          randomUUID(),
          batch,
          model,
          supplier,
          hasData ? 'BRASS' : null,
          hasData ? new Date() : null
        ]
      )
      return batch
    }
    const weighed = await mk(false)
    const conferred = await mk(true)
    await ds.undoLastMigration() // histórico de ações
    await ds.undoLastMigration() // link de catálogo
    await ds.undoLastMigration() // versão do token
    await ds.undoLastMigration() // siglas
    await ds.undoLastMigration() // altura da imagem da campanha
    await ds.undoLastMigration() // paletas de campanha
    await ds.undoLastMigration() // vínculo de campanhas
    await ds.undoLastMigration() // campanhas
    await ds.undoLastMigration() // histórico de slug
    await ds.undoLastMigration() // favoritos
    await ds.undoLastMigration() // foco por imagem
    await ds.undoLastMigration() // endurecimento das regras de carrinho
    await ds.undoLastMigration() // desconto confirmado
    await ds.undoLastMigration() // regras de carrinho
    await ds.undoLastMigration() // promoções
    await ds.undoLastMigration() // confirmação do pedido
    await ds.undoLastMigration() // vínculo venda-pedido
    await ds.undoLastMigration() // itens do pedido
    await ds.undoLastMigration() // leads → orders
    await ds.undoLastMigration()
    const left = (
      await ds.query(`SELECT batch_id, conferred_at FROM batch_item_specs`)
    ).map((r: { batch_id: string }) => r.batch_id)
    expect(left).toContain(conferred)
    expect(left).not.toContain(weighed)
    const col = await ds.query(
      `SELECT is_nullable FROM information_schema.columns WHERE table_name='batch_item_specs' AND column_name='conferred_at'`
    )
    expect(col[0].is_nullable).toBe('NO')
    await ds.runMigrations()
    const col2 = await ds.query(
      `SELECT is_nullable FROM information_schema.columns WHERE table_name='batch_item_specs' AND column_name='conferred_at'`
    )
    expect(col2[0].is_nullable).toBe('YES')
  })
})
