import { randomUUID, UUID } from 'crypto'
import { QueryFailedError } from 'typeorm'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import {
  blockerOf,
  OPEN_BLOCKERS,
  OpenBlocker
} from '@/modules/quality/domain/services/open-blockers'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { findOpenBlockers } from '@/shared/infra/persistence/typeorm/quality/occurrence-open-blockers'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier
} from '../specs/specs-fixture'

/**
 * Precedência dos bloqueios de `open`: a ordem de OPEN_BLOCKERS é a do SQL
 * (o CASE é montado a partir dela) e o índice único vira o mesmo marcador.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/open-blockers --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('bloqueios de abertura de ocorrência (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const user = randomUUID() as UUID

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
  })
  afterAll(async () => drop?.())

  /** Peça que vale para TODOS os motivos de `blockers` ao mesmo tempo. */
  const pieceWith = async (blockers: OpenBlocker[]) => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    const open = blockers.includes('ALREADY_OPEN')
    const status = blockers.includes('NOT_IN_STOCK')
      ? open
        ? 'QUARANTINE'
        : 'SOLD'
      : 'IN_STOCK'
    const id = await addProduct(ds, batch, model, status)
    if (open)
      await ds.query(
        `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
         VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'OPEN', $3)`,
        [randomUUID(), id, user]
      )
    if (blockers.includes('NO_SUPPLIER'))
      await ds.query(`UPDATE batches SET supplier_id = $2 WHERE id = $1`, [
        batch,
        randomUUID()
      ])
    if (blockers.includes('IN_PENDING_SHIPMENT'))
      await ds.query(
        `INSERT INTO shipments (id, reseller_id, product_ids, status) VALUES ($1, $2, $3, 'PENDING')`,
        [randomUUID(), randomUUID(), [id]]
      )
    if (blockers.includes('IN_PENDING_SALE'))
      await ds.query(
        `INSERT INTO sales (id, reseller_id, product_ids, sale_date, total_amount, payment_method, number_installments, installments_interval, status)
         VALUES ($1, $2, $3, '2026-08-01', 60, 'CASH', 1, 30, 'PENDING')`,
        [randomUUID(), randomUUID(), [id]]
      )
    return id
  }
  const blockerFor = async (id: string) =>
    (await findOpenBlockers(ds, [id])).get(id)?.blocker

  it('cada motivo sozinho é reconhecido', async () => {
    for (const b of OPEN_BLOCKERS)
      expect(await blockerFor(await pieceWith([b]))).toBe(b)
  })

  it('com dois motivos juntos, vence o que vem antes em OPEN_BLOCKERS (todos os pares)', async () => {
    for (const [i, first] of OPEN_BLOCKERS.entries())
      for (const second of OPEN_BLOCKERS.slice(i + 1)) {
        const id = await pieceWith([first, second])
        expect(await blockerFor(id)).toBe(first)
      }
  })

  it('quarentena com ocorrência aberta: ALREADY_OPEN, não NOT_IN_STOCK', async () => {
    const id = await pieceWith(['ALREADY_OPEN', 'NOT_IN_STOCK'])
    const status = (
      await ds.query(`SELECT status FROM products WHERE id = $1`, [id])
    )[0].status
    expect(status).toBe('QUARANTINE')
    expect(await blockerFor(id)).toBe('ALREADY_OPEN')
  })

  it('violação do índice único vira o erro com marcador ALREADY_OPEN (409 em pt)', async () => {
    const violation = new QueryFailedError('INSERT', [], {
      code: '23505',
      constraint: 'UQ_quality_occurrences_open_product'
    } as never)
    const repo = new QualityOccurrenceTypeOrmRepository({
      manager: {
        transaction: async () => {
          throw violation
        }
      }
    } as never)
    const error = await repo
      .open({
        id: randomUUID() as UUID,
        productId: randomUUID() as UUID,
        reason: 'DAMAGE',
        reasonNote: null,
        origin: 'ARRIVAL',
        returnId: null,
        openedBy: user
      } as never)
      .catch((e) => e)
    expect(blockerOf(error)).toBe('ALREADY_OPEN')
    expect(error.getStatus()).toBe(409)
    expect(error.message).toBe('A peça já tem uma ocorrência aberta')
  })
})
