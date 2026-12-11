import { ConflictException, NotFoundException } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import {
  blockedOccurrenceError,
  blockerOf
} from '@/modules/quality/domain/services/open-blockers'
import { OpenOutOfSpecOccurrencesUseCase } from '@/modules/specs/application/use-cases/open-out-of-spec-occurrences.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { BatchItemSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/batch-item-spec.typeorm.repository'
import { ItemPiecesTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-pieces.typeorm-query.repository'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases
} from './specs-fixture'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/out-of-spec --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Ocorrência fora do combinado pelo item (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let uc: ReturnType<typeof buildSpecsUseCases>
  let occRepo: QualityOccurrenceTypeOrmRepository
  let openOne: OpenQualityOccurrenceUseCase
  let outOfSpec: OpenOutOfSpecOccurrencesUseCase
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
    uc = buildSpecsUseCases(ds)
    occRepo = new QualityOccurrenceTypeOrmRepository(
      ds.getRepository(QualityOccurrenceTypeOrmEntity)
    )
    openOne = new OpenQualityOccurrenceUseCase(occRepo)
    outOfSpec = new OpenOutOfSpecOccurrencesUseCase(
      new BatchItemSpecTypeOrmRepository(ds),
      new ItemPiecesTypeOrmQueryRepository(ds),
      openOne
    )
  })
  afterAll(async () => drop?.())

  /** Item de 2 g combinado com 1,0 g pesado: fora. */
  const outItem = async () => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    await uc.upsertSpec.execute(model, supplier, { agreedWeightG: 2 })
    return { supplier, batch, model }
  }
  const confer = async (batch: UUID, model: UUID, measuredAvgWeightG: number) =>
    uc.upsertItem.execute(batch as never, model, { measuredAvgWeightG })
  const statusOf = async (id: string) =>
    (await ds.query(`SELECT status FROM products WHERE id=$1`, [id]))[0].status

  /** Uma peça de cada situação num item fora do combinado. */
  const scenario = async () => {
    const { supplier, batch, model } = await outItem()
    const inStock1 = await addProduct(ds, batch, model)
    const inStock2 = await addProduct(ds, batch, model)
    const sold = await addProduct(ds, batch, model, 'SOLD')
    const lost = await addProduct(ds, batch, model, 'LOST')
    const inShipment = await addProduct(ds, batch, model)
    const inSale = await addProduct(ds, batch, model)
    const alreadyOpen = await addProduct(ds, batch, model, 'QUARANTINE')
    await ds.query(
      `INSERT INTO shipments (id, reseller_id, product_ids, status) VALUES ($1, $2, $3, 'PENDING')`,
      [randomUUID(), randomUUID(), [inShipment]]
    )
    await ds.query(
      `INSERT INTO sales (id, reseller_id, product_ids, sale_date, total_amount, payment_method, number_installments, installments_interval, status)
       VALUES ($1, $2, $3, '2026-08-01', 60, 'CASH', 1, 30, 'PENDING')`,
      [randomUUID(), randomUUID(), [inSale]]
    )
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'OPEN', $3)`,
      [randomUUID(), alreadyOpen, user]
    )
    await confer(batch, model, 1)
    return {
      supplier,
      batch,
      model,
      inStock1,
      inStock2,
      sold,
      lost,
      inShipment,
      inSale,
      alreadyOpen
    }
  }

  it('abre OUT_OF_SPEC só nas peças IN_STOCK; as demais voltam em skipped com o motivo, sem 500', async () => {
    const s = await scenario()
    const res = await outOfSpec.execute(
      s.batch,
      s.model,
      { note: 'laudo' },
      user
    )

    expect(res.opened.map((o) => o.productId).sort()).toEqual(
      [s.inStock1, s.inStock2].sort()
    )
    for (const o of res.opened) {
      expect(o).toMatchObject({
        reason: 'OUT_OF_SPEC',
        origin: 'ARRIVAL',
        status: 'OPEN',
        reasonNote: 'laudo'
      })
    }
    const reasons = Object.fromEntries(
      res.skipped.map((x) => [x.productId, x.reason])
    )
    expect(reasons).toEqual({
      [s.sold]: 'NOT_IN_STOCK',
      [s.lost]: 'NOT_IN_STOCK',
      [s.inShipment]: 'IN_PENDING_SHIPMENT',
      [s.inSale]: 'IN_PENDING_SALE',
      [s.alreadyOpen]: 'ALREADY_OPEN'
    })
    for (const x of res.skipped) expect(x.serialNumber).toMatch(/^0126A-/)
    expect(await statusOf(s.inStock1)).toBe('QUARANTINE')
    expect(await statusOf(s.inShipment)).toBe('IN_STOCK')
    expect(await statusOf(s.sold)).toBe('SOLD')
    // as ignoradas não ganharam ocorrência nova
    const [{ n }] = await ds.query(
      `SELECT count(*)::int n FROM quality_occurrences WHERE reason='OUT_OF_SPEC'
          AND product_id = ANY($1)`,
      [[s.sold, s.lost, s.inShipment, s.inSale, s.alreadyOpen]]
    )
    expect(n).toBe(0)
  })

  it('lote com fornecedor apagado: peças viram skipped NO_SUPPLIER (sem 500)', async () => {
    const { batch, model } = await outItem()
    const p1 = await addProduct(ds, batch, model)
    const p2 = await addProduct(ds, batch, model)
    await confer(batch, model, 1)
    // batches.supplier_id não tem FK: o fornecedor some depois da conferência
    await ds.query(`UPDATE batches SET supplier_id = $2 WHERE id = $1`, [
      batch,
      randomUUID()
    ])
    const res = await outOfSpec.execute(batch, model, {}, user)
    expect(res.opened).toEqual([])
    expect(res.skipped.map((x) => [x.productId, x.reason]).sort()).toEqual(
      [
        [p1, 'NO_SUPPLIER'],
        [p2, 'NO_SUPPLIER']
      ].sort()
    )
    expect(await statusOf(p1)).toBe('IN_STOCK')
  })

  it('paridade: toda peça ignorada é exatamente uma que o open recusa, com o mesmo motivo', async () => {
    const s = await scenario()
    const pieces = await new ItemPiecesTypeOrmQueryRepository(
      ds
    ).listItemPieces(s.batch, s.model)
    const blocked = pieces.filter((p) => p.blocker !== null)
    const free = pieces.filter((p) => p.blocker === null)
    expect(blocked.length).toBe(5)
    expect(free.map((p) => p.productId).sort()).toEqual(
      [s.inStock1, s.inStock2].sort()
    )
    for (const p of blocked) {
      const err = await occRepo
        .open({
          id: randomUUID() as UUID,
          productId: p.productId,
          reason: 'OUT_OF_SPEC' as never,
          reasonNote: null,
          origin: 'ARRIVAL' as never,
          returnId: null,
          openedBy: user
        })
        .then(
          () => null,
          (e: unknown) => e
        )
      expect(blockerOf(err)).toBe(p.blocker)
    }
    for (const p of free) {
      await expect(
        occRepo.open({
          id: randomUUID() as UUID,
          productId: p.productId,
          reason: 'OUT_OF_SPEC' as never,
          reasonNote: null,
          origin: 'ARRIVAL' as never,
          returnId: null,
          openedBy: user
        })
      ).resolves.toBeUndefined()
    }
  })

  it('corrida: peça que deixa de ser abrível entre a consulta e o open vira skipped; as outras abrem', async () => {
    const s = await scenario()
    const racing = new OpenOutOfSpecOccurrencesUseCase(
      new BatchItemSpecTypeOrmRepository(ds),
      new ItemPiecesTypeOrmQueryRepository(ds),
      {
        execute: async (dto: never, userId: UUID) => {
          if ((dto as { productId: string }).productId === s.inStock1) {
            throw blockedOccurrenceError('NOT_IN_STOCK', 'já virou outra coisa')
          }
          return openOne.execute(dto, userId)
        }
      } as never
    )
    const res = await racing.execute(s.batch, s.model, {}, user)
    expect(res.opened.map((o) => o.productId)).toEqual([s.inStock2])
    expect(res.skipped.find((x) => x.productId === s.inStock1)?.reason).toBe(
      'NOT_IN_STOCK'
    )
  })

  it('erro inesperado numa peça não derruba as outras: devolve opened e skipped parciais e a falha em failed (sem 500)', async () => {
    const s = await scenario()
    const broken = new OpenOutOfSpecOccurrencesUseCase(
      new BatchItemSpecTypeOrmRepository(ds),
      new ItemPiecesTypeOrmQueryRepository(ds),
      {
        execute: async (dto: never, userId: UUID) => {
          if ((dto as { productId: string }).productId === s.inStock1) {
            throw new Error('falha de infra')
          }
          return openOne.execute(dto, userId)
        }
      } as never
    )
    const res = await broken.execute(s.batch, s.model, {}, user)
    expect(res.opened.map((o) => o.productId)).toEqual([s.inStock2])
    expect(res.failed.map((f) => f.productId)).toEqual([s.inStock1])
    expect(res.failed[0].message).toMatch(/Erro inesperado/)
    expect(res.skipped.map((x) => x.productId)).toContain(s.alreadyOpen)
    expect(await statusOf(s.inStock2)).toBe('QUARANTINE')
    expect(await statusOf(s.inStock1)).toBe('IN_STOCK')
  })

  it('item dentro do combinado: 409 em pt', async () => {
    const { batch, model } = await outItem()
    await addProduct(ds, batch, model)
    await confer(batch, model, 2)
    await expect(outOfSpec.execute(batch, model, {}, user)).rejects.toThrow(
      /dentro do combinado ou sem conferência/
    )
    await expect(
      outOfSpec.execute(batch, model, {}, user)
    ).rejects.toBeInstanceOf(ConflictException)
  })

  it('item sem conferência (nada registrado, ou só peça pesada): 409', async () => {
    const { batch, model } = await outItem()
    const p = await addProduct(ds, batch, model)
    await expect(
      outOfSpec.execute(batch, model, {}, user)
    ).rejects.toBeInstanceOf(ConflictException)
    await uc.setWeight.execute(p, 0.5) // pesar não confere
    await expect(
      outOfSpec.execute(batch, model, {}, user)
    ).rejects.toBeInstanceOf(ConflictException)
    expect(await statusOf(p)).toBe('IN_STOCK')
  })

  it('lote ou modelo inexistente: 404', async () => {
    const { batch } = await outItem()
    await expect(
      outOfSpec.execute(randomUUID() as UUID, randomUUID() as UUID, {}, user)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      outOfSpec.execute(batch, randomUUID() as UUID, {}, user)
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('duas chamadas seguidas: a segunda ignora tudo com ALREADY_OPEN, sem erro', async () => {
    const s = await scenario()
    await outOfSpec.execute(s.batch, s.model, {}, user)
    const again = await outOfSpec.execute(s.batch, s.model, {}, user)
    expect(again.opened).toEqual([])
    const byProduct = Object.fromEntries(
      again.skipped.map((x) => [x.productId, x.reason])
    )
    expect(byProduct[s.inStock1]).toBe('ALREADY_OPEN')
    expect(byProduct[s.inStock2]).toBe('ALREADY_OPEN')
  })
})
