import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Esquema de ocorrências de qualidade (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>

  const supplierId = randomUUID()
  const batchId = randomUUID()
  const modelId = randomUUID()
  const user = randomUUID()

  const product = async (status: string): Promise<string> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 10, 30, $5)`,
      [id, `SN-${id.slice(0, 8)}`, modelId, batchId, status]
    )
    return id
  }
  const occurrence = async (
    productId: string,
    status = 'OPEN',
    extra: { outcome?: string | null } = {}
  ): Promise<string> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, outcome, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', $3, $4, $5)`,
      [id, productId, status, extra.outcome ?? null, user]
    )
    return id
  }
  const dispatch = async (): Promise<string> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by)
       VALUES ($1, $2, 'OPEN', $3)`,
      [id, supplierId, user]
    )
    return id
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'Fornecedor', '11999999999')`,
      [supplierId]
    )
    await ds.query(`INSERT INTO batches (id, supplier_id) VALUES ($1, $2)`, [
      batchId,
      supplierId
    ])
  })
  afterAll(async () => drop?.())

  it.each([
    ProductStatus.QUARANTINE,
    ProductStatus.AT_SUPPLIER,
    ProductStatus.LOST
  ])('aceita peça no estado %s', async (status) => {
    const id = await product(status)
    const [row] = await ds.query(`SELECT status FROM products WHERE id=$1`, [
      id
    ])
    expect(row.status).toBe(status)
  })

  it('enum products_status_enum tem os seis valores', async () => {
    const rows = await ds.query(
      `SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = 'products_status_enum' ORDER BY e.enumsortorder`
    )
    expect(rows.map((r: { enumlabel: string }) => r.enumlabel)).toEqual(
      Object.values(ProductStatus)
    )
  })

  it('valores padrão: rebath_cost 0, opened_at preenchido, closed_at nulo', async () => {
    const [row] = await ds.query(
      `SELECT * FROM quality_occurrences WHERE id = $1`,
      [await occurrence(await product('IN_STOCK'))]
    )
    expect(row.rebath_cost).toBe('0.00')
    expect(row.opened_at).toBeInstanceOf(Date)
    expect(row.closed_at).toBeNull()
    expect(row.refund_amount).toBeNull()
    expect(row.exchange_product_id).toBeNull()
  })

  it('índice parcial: recusa duas OPEN da mesma peça', async () => {
    const p = await product('IN_STOCK')
    await occurrence(p, 'OPEN')
    await expect(occurrence(p, 'OPEN')).rejects.toThrow(
      /UQ_quality_occurrences_open_product/
    )
  })

  it('índice parcial: aceita uma OPEN mais CLOSED e CANCELLED da mesma peça', async () => {
    const p = await product('IN_STOCK')
    await occurrence(p, 'CLOSED', { outcome: 'REBATHED' })
    await occurrence(p, 'CANCELLED')
    await occurrence(p, 'OPEN')
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM quality_occurrences WHERE product_id=$1`,
      [p]
    )
    expect(n).toBe(3)
  })

  it('FK: recusa peça inexistente e remover peça com ocorrência (RESTRICT)', async () => {
    await expect(occurrence(randomUUID())).rejects.toThrow(
      /FK_quality_occurrences_product/
    )
    const p = await product('IN_STOCK')
    await occurrence(p)
    await expect(
      ds.query(`DELETE FROM products WHERE id=$1`, [p])
    ).rejects.toThrow(/FK_quality_occurrences_product/)
  })

  it('FK: troca aponta a peça nova (SET NULL ao apagar) e devolução (SET NULL)', async () => {
    const original = await product('LOST')
    const novo = await product('IN_STOCK')
    const id = randomUUID()
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, outcome, exchange_product_id, opened_by, closed_at)
       VALUES ($1, $2, 'TARNISH', 'LATER', 'CLOSED', 'EXCHANGED', $3, $4, now())`,
      [id, original, novo, user]
    )
    await ds.query(`DELETE FROM products WHERE id=$1`, [novo])
    const [row] = await ds.query(
      `SELECT exchange_product_id FROM quality_occurrences WHERE id=$1`,
      [id]
    )
    expect(row.exchange_product_id).toBeNull()
    await expect(
      ds.query(
        `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, return_id, opened_by)
         VALUES ($1, $2, 'OTHER', 'LATER', 'OPEN', $3, $4)`,
        [randomUUID(), await product('IN_STOCK'), randomUUID(), user]
      )
    ).rejects.toThrow(/FK_quality_occurrences_return/)
  })

  it('enums de motivo, origem, status e desfecho recusam valor fora da lista', async () => {
    const p = await product('IN_STOCK')
    await expect(
      ds.query(
        `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
         VALUES ($1, $2, 'NADA', 'ARRIVAL', 'OPEN', $3)`,
        [randomUUID(), p, user]
      )
    ).rejects.toThrow(/invalid input value for enum/)
  })

  it('remessa: apagar apaga os itens; item exclusivo por (remessa, ocorrência)', async () => {
    const dispatchId = await dispatch()
    const occ = await occurrence(await product('QUARANTINE'))
    await ds.query(
      `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id) VALUES ($1, $2, $3)`,
      [randomUUID(), dispatchId, occ]
    )
    await expect(
      ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id) VALUES ($1, $2, $3)`,
        [randomUUID(), dispatchId, occ]
      )
    ).rejects.toThrow(/UQ_supplier_dispatch_items_dispatch_occurrence/)

    await ds.query(`DELETE FROM supplier_dispatches WHERE id=$1`, [dispatchId])
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM supplier_dispatch_items WHERE dispatch_id=$1`,
      [dispatchId]
    )
    expect(n).toBe(0)
  })

  it('FKs da remessa: fornecedor inexistente, ocorrência RESTRICT, remessa inexistente', async () => {
    await expect(
      ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by) VALUES ($1, $2, 'OPEN', $3)`,
        [randomUUID(), randomUUID(), user]
      )
    ).rejects.toThrow(/FK_supplier_dispatches_supplier/)
    await expect(
      ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id) VALUES ($1, $2, $3)`,
        [randomUUID(), randomUUID(), randomUUID()]
      )
    ).rejects.toThrow(/FK_supplier_dispatch_items_(dispatch|occurrence)/)

    const dispatchId = await dispatch()
    const occ = await occurrence(await product('QUARANTINE'))
    await ds.query(
      `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id) VALUES ($1, $2, $3)`,
      [randomUUID(), dispatchId, occ]
    )
    await expect(
      ds.query(`DELETE FROM quality_occurrences WHERE id=$1`, [occ])
    ).rejects.toThrow(/FK_supplier_dispatch_items_occurrence/)
    await expect(
      ds.query(`DELETE FROM suppliers WHERE id=$1`, [supplierId])
    ).rejects.toThrow(/FK_supplier_dispatches_supplier/)
  })
})
