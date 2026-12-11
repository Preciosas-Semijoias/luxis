import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d(
  'Ocorrências de qualidade: reservar, cancelar, listar (Postgres real)',
  () => {
    let ds: DataSource
    let drop: () => Promise<void>
    let open: OpenQualityOccurrenceUseCase
    let cancel: CancelQualityOccurrenceUseCase
    let list: ListQualityOccurrencesUseCase

    const supplierId = randomUUID() as UUID
    const otherSupplierId = randomUUID() as UUID
    const batchId = randomUUID()
    const otherBatchId = randomUUID()
    const modelId = randomUUID()
    const user = randomUUID() as UUID

    const product = async (
      status: string,
      batch: string = batchId
    ): Promise<UUID> => {
      const id = randomUUID() as UUID
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 10, 30, $5)`,
        [id, `SN-${id.slice(0, 8)}`, modelId, batch, status]
      )
      return id
    }
    const statusOf = async (id: string): Promise<string> =>
      (await ds.query(`SELECT status FROM products WHERE id=$1`, [id]))[0]
        .status
    const occurrencesOf = async (productId: string) =>
      ds.query(`SELECT * FROM quality_occurrences WHERE product_id=$1`, [
        productId
      ])
    const dto = (productId: UUID, extra: object = {}) => ({
      productId,
      reason: QualityReason.DAMAGE,
      origin: QualityOrigin.ARRIVAL,
      ...extra
    })

    beforeAll(async () => {
      ;({ ds, drop } = await createMigratedTempDb([
        ProductTypeOrmEntity,
        ReturnTypeOrmEntity,
        SupplierTypeOrmEntity,
        QualityOccurrenceTypeOrmEntity,
        SupplierDispatchTypeOrmEntity,
        SupplierDispatchItemTypeOrmEntity
      ]))
      for (const [id, name] of [
        [supplierId, 'Fornecedor A'],
        [otherSupplierId, 'Fornecedor B']
      ]) {
        await ds.query(
          `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
          [id, name]
        )
      }
      await ds.query(`INSERT INTO batches (id, supplier_id) VALUES ($1, $2)`, [
        batchId,
        supplierId
      ])
      await ds.query(`INSERT INTO batches (id, supplier_id) VALUES ($1, $2)`, [
        otherBatchId,
        otherSupplierId
      ])
      await ds.query(
        `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Brinco Gota', 'brinco gota', $2, 30, 'x', 'brinco-gota')`,
        [modelId, randomUUID()]
      )
      const repo = new QualityOccurrenceTypeOrmRepository(
        ds.getRepository(QualityOccurrenceTypeOrmEntity)
      )
      open = new OpenQualityOccurrenceUseCase(repo)
      cancel = new CancelQualityOccurrenceUseCase(repo)
      list = new ListQualityOccurrencesUseCase(repo)
    })
    afterAll(async () => drop?.())

    it('abrir: peça vai a QUARANTINE e nasce uma ocorrência OPEN', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      const result = await open.execute(
        dto(p, { reasonNote: '  riscada  ', reason: QualityReason.OTHER }),
        user
      )
      expect(await statusOf(p)).toBe(ProductStatus.QUARANTINE)
      const rows = await occurrencesOf(p)
      expect(rows).toHaveLength(1)
      expect(rows[0].status).toBe(OccurrenceStatus.OPEN)
      expect(rows[0].opened_by).toBe(user)
      expect(result).toMatchObject({
        productId: p,
        modelName: 'Brinco Gota',
        supplierId,
        supplierName: 'Fornecedor A',
        reason: QualityReason.OTHER,
        reasonNote: 'riscada',
        status: OccurrenceStatus.OPEN,
        outcome: null,
        unitCost: 10,
        supplierCost: 0,
        daysAtSupplier: null,
        closedAt: null
      })
    })

    it.each([
      ProductStatus.ASSIGNED,
      ProductStatus.SOLD,
      ProductStatus.QUARANTINE,
      ProductStatus.AT_SUPPLIER,
      ProductStatus.LOST
    ])('recusa peça %s com 409 e nada muda', async (status) => {
      const p = await product(status)
      await expect(open.execute(dto(p), user)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect(await statusOf(p)).toBe(status)
      expect(await occurrencesOf(p)).toHaveLength(0)
    })

    it('recusa peça já reservada (segunda abertura) com 409', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      await open.execute(dto(p), user)
      await expect(open.execute(dto(p), user)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect(await occurrencesOf(p)).toHaveLength(1)
      expect(await statusOf(p)).toBe(ProductStatus.QUARANTINE)
    })

    it('recusa peça inexistente com 404 e nada nasce', async () => {
      const before = await ds.query(
        `SELECT count(*)::int AS n FROM quality_occurrences`
      )
      await expect(
        open.execute(dto(randomUUID() as UUID), user)
      ).rejects.toBeInstanceOf(NotFoundException)
      const after = await ds.query(
        `SELECT count(*)::int AS n FROM quality_occurrences`
      )
      expect(after[0].n).toBe(before[0].n)
    })

    it('duas aberturas simultâneas da mesma peça: uma só nasce, a outra é 409', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      const results = await Promise.allSettled([
        open.execute(dto(p), user),
        open.execute(dto(p), randomUUID() as UUID)
      ])
      const ok = results.filter((r) => r.status === 'fulfilled')
      const failed = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      )
      expect(ok).toHaveLength(1)
      expect(failed).toHaveLength(1)
      expect(failed[0].reason).toBeInstanceOf(ConflictException)
      expect(await occurrencesOf(p)).toHaveLength(1)
      expect(await statusOf(p)).toBe(ProductStatus.QUARANTINE)
    })

    it('índice parcial violado (peça já em estoque com OPEN) vira 409', async () => {
      // simula corrida que passou pela checagem de estado: peça IN_STOCK com OPEN
      const p = await product(ProductStatus.IN_STOCK)
      await ds.query(
        `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'OPEN', $3)`,
        [randomUUID(), p, user]
      )
      await expect(open.execute(dto(p), user)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect(await statusOf(p)).toBe(ProductStatus.IN_STOCK)
    })

    it('transação: falha na inserção desfaz a mudança de estado da peça', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      await expect(
        open.execute(dto(p, { returnId: randomUUID() }), user)
      ).rejects.toBeInstanceOf(NotFoundException)
      expect(await statusOf(p)).toBe(ProductStatus.IN_STOCK)
      expect(await occurrencesOf(p)).toHaveLength(0)
    })

    it('returnId opcional existente é aceito e gravado', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      const returnId = randomUUID()
      await ds.query(
        `INSERT INTO returns (id, reseller_id, product_ids, status)
       VALUES ($1, $2, $3, 'PENDING')`,
        [returnId, randomUUID(), [p]]
      )
      await open.execute(dto(p, { returnId }), user)
      const rows = await occurrencesOf(p)
      expect(rows[0].return_id).toBe(returnId)
    })

    it('cancelar: peça volta a IN_STOCK, ocorrência CANCELLED com closed_at', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      const { id } = await open.execute(dto(p), user)
      await cancel.execute(id)
      expect(await statusOf(p)).toBe(ProductStatus.IN_STOCK)
      const [row] = await occurrencesOf(p)
      expect(row.status).toBe(OccurrenceStatus.CANCELLED)
      expect(row.closed_at).toBeInstanceOf(Date)
      // e a peça pode ser reservada de novo
      await open.execute(dto(p), user)
      expect(await statusOf(p)).toBe(ProductStatus.QUARANTINE)
    })

    it('cancelar ocorrência não OPEN é recusado (409) sem mexer na peça', async () => {
      for (const status of ['CLOSED', 'CANCELLED']) {
        const p = await product(ProductStatus.IN_STOCK)
        const id = randomUUID()
        await ds.query(
          `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, outcome, opened_by)
         VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', $3, $4, $5)`,
          [id, p, status, status === 'CLOSED' ? 'REBATHED' : null, user]
        )
        await expect(cancel.execute(id as UUID)).rejects.toBeInstanceOf(
          ConflictException
        )
        expect(await statusOf(p)).toBe(ProductStatus.IN_STOCK)
      }
    })

    it('cancelar com a peça fora de QUARANTINE é recusado (409)', async () => {
      const p = await product(ProductStatus.IN_STOCK)
      const { id } = await open.execute(dto(p), user)
      await ds.query(`UPDATE products SET status='AT_SUPPLIER' WHERE id=$1`, [
        p
      ])
      await expect(cancel.execute(id)).rejects.toBeInstanceOf(ConflictException)
      expect(await statusOf(p)).toBe(ProductStatus.AT_SUPPLIER)
      const [row] = await occurrencesOf(p)
      expect(row.status).toBe(OccurrenceStatus.OPEN)
    })

    it('cancelar inexistente é 404', async () => {
      await expect(cancel.execute(randomUUID() as UUID)).rejects.toBeInstanceOf(
        NotFoundException
      )
    })

    describe('listagem', () => {
      it('filtra por status e fornecedor; junta produto, modelo, lote e fornecedor', async () => {
        const a = await product(ProductStatus.IN_STOCK)
        const b = await product(ProductStatus.IN_STOCK, otherBatchId)
        const oa = await open.execute(dto(a), user)
        const ob = await open.execute(dto(b), user)
        await cancel.execute(oa.id)

        const bySupplier = await list.execute({ supplierId: otherSupplierId })
        expect(bySupplier.map((r) => r.id)).toContain(ob.id)
        expect(bySupplier.every((r) => r.supplierId === otherSupplierId)).toBe(
          true
        )
        expect(bySupplier.find((r) => r.id === ob.id)?.supplierName).toBe(
          'Fornecedor B'
        )

        const cancelled = await list.execute({
          status: OccurrenceStatus.CANCELLED
        })
        expect(cancelled.map((r) => r.id)).toContain(oa.id)
        expect(
          cancelled.every((r) => r.status === OccurrenceStatus.CANCELLED)
        ).toBe(true)
      })

      it('supplierCost segue a tabela e daysAtSupplier vem do primeiro sent_at', async () => {
        const p = await product(ProductStatus.IN_STOCK)
        const { id } = await open.execute(dto(p), user)
        const dispatchId = randomUUID()
        await ds.query(
          `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by)
         VALUES ($1, $2, 'SENT', $3)`,
          [dispatchId, supplierId, user]
        )
        await ds.query(
          `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - interval '10 days 1 hour')`,
          [randomUUID(), dispatchId, id]
        )
        const dispatch2 = randomUUID()
        await ds.query(
          `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by)
         VALUES ($1, $2, 'SENT', $3)`,
          [dispatch2, supplierId, user]
        )
        await ds.query(
          `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - interval '2 days')`,
          [randomUUID(), dispatch2, id]
        )
        let row = (await list.execute({})).find((r) => r.id === id)
        expect(row?.daysAtSupplier).toBe(10)
        expect(row?.supplierCost).toBe(0)

        await ds.query(
          `UPDATE quality_occurrences SET status='CLOSED', outcome=$2, refund_amount=4, closed_at=timezone('UTC', now()) WHERE id=$1`,
          [id, QualityOutcome.REFUNDED]
        )
        row = (await list.execute({})).find((r) => r.id === id)
        expect(row?.supplierCost).toBe(6)
        expect(row?.refundAmount).toBe(4)
      })
    })
  }
)
