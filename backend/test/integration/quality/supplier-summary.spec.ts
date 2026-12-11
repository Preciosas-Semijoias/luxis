import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { GetSupplierQualitySummaryUseCase } from '@/modules/quality/application/use-cases/get-supplier-quality-summary.use-case'
import { SUPPLIER_OVERDUE_DAYS } from '@/modules/quality/domain/services/supplier-overdue'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ItemConferenceTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-conference.typeorm-query.repository'
import { SupplierQualityTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-quality.typeorm-query.repository'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/supplier-summary --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Resumo de qualidade por fornecedor (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let useCase: GetSupplierQualitySummaryUseCase

  const supA = randomUUID() as UUID
  const supB = randomUUID() as UUID
  const supEmpty = randomUUID() as UUID
  const batchA = randomUUID() as UUID
  const batchB = randomUUID() as UUID
  const batchEmpty = randomUUID() as UUID
  const modelId = randomUUID()
  const user = randomUUID()
  let seq = 0

  const piece = async (batch: UUID, unitCost: number, status: string) => {
    const id = randomUUID()
    seq += 1
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, $5, 30, $6)`,
      [
        id,
        `1126A-BR-BGO-${String(seq).padStart(3, '0')}`,
        modelId,
        batch,
        unitCost,
        status
      ]
    )
    return id
  }
  const bySupplier = async (id: UUID) => {
    const row = (await useCase.execute()).find((r) => r.supplierId === id)
    if (!row) throw new Error(`fornecedor ${id} fora do resumo`)
    return row
  }
  /** Ocorrência direto no banco; `sentDaysAgo`/`resolvedAfterDays` em dias. */
  const occurrence = async (o: {
    batch: UUID
    unitCost?: number
    status: OccurrenceStatus
    outcome?: QualityOutcome
    rebathCost?: number
    refundAmount?: number
    sentDaysAgo?: number
    resolvedAfterDays?: number
  }) => {
    const productId = await piece(
      o.batch,
      o.unitCost ?? 10,
      o.status === OccurrenceStatus.OPEN
        ? ProductStatus.QUARANTINE
        : ProductStatus.LOST
    )
    const id = randomUUID()
    const sent = o.sentDaysAgo
    await ds.query(
      `INSERT INTO quality_occurrences
         (id, product_id, reason, origin, status, outcome, rebath_cost, refund_amount, opened_by, closed_at)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', $3::quality_occurrences_status_enum, $4, $5, $6, $7,
               CASE WHEN $3::text = 'OPEN' THEN NULL
                    WHEN $8::int IS NULL THEN timezone('UTC', now())
                    ELSE timezone('UTC', now()) - ($8::int - $9::int) * interval '1 day' END)`,
      [
        id,
        productId,
        o.status,
        o.outcome ?? null,
        o.rebathCost ?? 0,
        o.refundAmount ?? null,
        user,
        sent ?? null,
        o.resolvedAfterDays ?? 0
      ]
    )
    if (sent !== undefined) {
      const dispatchId = randomUUID()
      const supplier = (
        await ds.query(`SELECT supplier_id FROM batches WHERE id=$1`, [o.batch])
      )[0].supplier_id
      await ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by) VALUES ($1, $2, 'SENT', $3)`,
        [dispatchId, supplier, user]
      )
      await ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - $4::int * interval '1 day')`,
        [randomUUID(), dispatchId, id, sent]
      )
    }
    return id
  }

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
    for (const [id, name] of [
      [supA, 'Fornecedor A'],
      [supB, 'Fornecedor B'],
      [supEmpty, 'Fornecedor Vazio']
    ]) {
      await ds.query(
        `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
        [id, name]
      )
    }
    for (const [id, sup] of [
      [batchA, supA],
      [batchB, supB],
      [batchEmpty, supEmpty]
    ]) {
      await ds.query(
        `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-11-13')`,
        [id, sup]
      )
    }
    await ds.query(
      `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Brinco', 'brinco', $2, 30, 'x', 'brinco')`,
      [modelId, randomUUID()]
    )
    useCase = new GetSupplierQualitySummaryUseCase(
      new SupplierQualityTypeOrmQueryRepository(ds),
      new ItemConferenceTypeOrmQueryRepository(ds)
    )
  })
  afterAll(async () => drop?.())

  it('constante de atraso é 30 dias', () => {
    expect(SUPPLIER_OVERDUE_DAYS).toBe(30)
  })

  it('sem ocorrências: lista vazia (banco próprio, não depende da ordem dos testes)', async () => {
    const empty = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ])
    try {
      const fresh = new GetSupplierQualitySummaryUseCase(
        new SupplierQualityTypeOrmQueryRepository(empty.ds),
        new ItemConferenceTypeOrmQueryRepository(empty.ds)
      )
      expect(await fresh.execute()).toEqual([])
    } finally {
      await empty.drop()
    }
  })

  describe('conjunto conhecido', () => {
    let overdueOccurrence: string
    beforeAll(async () => {
      // Fornecedor A (peças de custo 10 salvo indicação)
      await occurrence({
        batch: batchA,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.REBATHED,
        rebathCost: 5,
        sentDaysAgo: 20,
        resolvedAfterDays: 10
      })
      await occurrence({
        batch: batchA,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.EXCHANGED,
        sentDaysAgo: 12,
        resolvedAfterDays: 4
      })
      await occurrence({
        batch: batchA,
        unitCost: 10,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 6,
        sentDaysAgo: 9,
        resolvedAfterDays: 4
      })
      await occurrence({
        batch: batchA,
        unitCost: 12.5,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.UNRESOLVED_LOSS,
        sentDaysAgo: 8,
        resolvedAfterDays: 4
      })
      // perda direta sem remessa: conta no desfecho e no custo, fora da demora média
      await occurrence({
        batch: batchA,
        unitCost: 7,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
      // abertas: uma sem envio, uma enviada há 31 dias (atrasada), uma há 29
      await occurrence({ batch: batchA, status: OccurrenceStatus.OPEN })
      overdueOccurrence = await occurrence({
        batch: batchA,
        status: OccurrenceStatus.OPEN,
        sentDaysAgo: 31
      })
      await occurrence({
        batch: batchA,
        status: OccurrenceStatus.OPEN,
        sentDaysAgo: 29
      })
      // cancelada: fora de tudo
      await occurrence({
        batch: batchA,
        unitCost: 999,
        status: OccurrenceStatus.CANCELLED
      })
      // Fornecedor B: uma única ocorrência aberta
      await occurrence({ batch: batchB, status: OccurrenceStatus.OPEN })
    })

    it('contagens, custo total e demora média por fornecedor; vazio omitido', async () => {
      const rows = await useCase.execute()
      expect(rows.map((r) => r.supplierName)).toEqual([
        'Fornecedor A',
        'Fornecedor B'
      ])
      const a = rows[0]
      expect(a).toEqual({
        supplierId: supA,
        supplierName: 'Fornecedor A',
        occurrences: 8, // 5 fechadas + 3 abertas; cancelada fora
        openCount: 3,
        overdueCount: 1,
        rebathedCount: 1,
        exchangedCount: 1,
        refundedCount: 1,
        lostCount: 2,
        // 5 (rebanho) + 0 (troca) + (10-6) + 12.5 + 7
        totalCost: 28.5,
        // (10 + 4 + 4 + 4) / 4: a perda direta sem envio fica de fora
        averageDaysToResolve: 5.5,
        itemsConferred: 0,
        itemsOutOfSpec: 0,
        avgWeightDeviationPct: null,
        avgAbsWeightDeviationPct: null
      })
      expect(rows[1]).toEqual({
        supplierId: supB,
        supplierName: 'Fornecedor B',
        occurrences: 1,
        openCount: 1,
        overdueCount: 0,
        rebathedCount: 0,
        exchangedCount: 0,
        refundedCount: 0,
        lostCount: 0,
        totalCost: 0,
        averageDaysToResolve: null,
        itemsConferred: 0,
        itemsOutOfSpec: 0,
        avgWeightDeviationPct: null,
        avgAbsWeightDeviationPct: null
      })
    })

    it('atraso usa o relógio do banco: 31 dias atrasa, 29 não', async () => {
      let a = await bySupplier(supA)
      expect(a.overdueCount).toBe(1)
      await ds.query(
        `UPDATE supplier_dispatch_items SET sent_at = timezone('UTC', now()) - interval '29 days' WHERE occurrence_id = $1`,
        [overdueOccurrence]
      )
      a = await bySupplier(supA)
      expect(a.overdueCount).toBe(0)
      await ds.query(
        `UPDATE supplier_dispatch_items SET sent_at = timezone('UTC', now()) - interval '31 days' WHERE occurrence_id = $1`,
        [overdueOccurrence]
      )
      expect((await bySupplier(supA)).overdueCount).toBe(1)
    })

    it('reenvio (2 linhas de item da mesma ocorrência) não infla contagem nem custo', async () => {
      // Fornecedor só deste teste: os números absolutos valem por construção,
      // não por ordem de execução nem por dados de outros testes.
      const supC = randomUUID() as UUID
      const batchC = randomUUID() as UUID
      await ds.query(
        `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'Fornecedor C', '11999999999')`,
        [supC]
      )
      await ds.query(
        `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-11-13')`,
        [batchC, supC]
      )
      const emptyRow = {
        occurrences: 0,
        openCount: 0,
        overdueCount: 0,
        totalCost: 0
      }
      const before =
        (await useCase.execute()).find((r) => r.supplierId === supC) ?? emptyRow
      // ocorrência aberta enviada duas vezes (remessa fechada + nova).
      const id = await occurrence({
        batch: batchC,
        status: OccurrenceStatus.OPEN,
        sentDaysAgo: 40
      })
      const dispatchId = randomUUID()
      await ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by) VALUES ($1, $2, 'SENT', $3)`,
        [dispatchId, supC, user]
      )
      await ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - interval '5 days')`,
        [randomUUID(), dispatchId, id]
      )
      const after = await bySupplier(supC)
      expect(after.occurrences).toBe(before.occurrences + 1)
      expect(after.openCount).toBe(before.openCount + 1)
      // atraso pelo PRIMEIRO envio (40 dias), contado uma vez
      expect(after.overdueCount).toBe(before.overdueCount + 1)
      expect(after.totalCost).toBe(before.totalCost)
      // fechada com duas linhas: um desfecho, um custo, uma demora
      const closed = await occurrence({
        batch: batchC,
        unitCost: 20,
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.UNRESOLVED_LOSS,
        sentDaysAgo: 10,
        resolvedAfterDays: 6
      })
      await ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - interval '2 days')`,
        [randomUUID(), dispatchId, closed]
      )
      const final = await bySupplier(supC)
      expect(final.lostCount).toBe(1)
      expect(final.totalCost).toBe(20)
      expect(final.averageDaysToResolve).toBe(6)
    })

    it('ocorrência cancelada nunca soma (custo 999 ignorado)', async () => {
      const a = await bySupplier(supA)
      expect(a.totalCost).toBe(28.5)
      expect(a.occurrences).toBe(8)
    })
  })
})
