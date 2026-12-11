import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { ConflictException, UnprocessableEntityException } from '@nestjs/common'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { DeleteBatchUseCase } from '@/modules/batch/application/use-cases/delete-batch.use-case'
import { DeleteProductUseCase } from '@/modules/product/application/use-cases/delete-product.use-case'
import { DeleteSupplierUseCase } from '@/modules/supplier/application/use-cases/delete-supplier.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { SupplierTypeOrmRepository } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.repository'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'

/**
 * Fix wave final (revisão da parte 2), Postgres real:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/fix-wave --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('fix wave final de qualidade (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let openOcc: OpenQualityOccurrenceUseCase
  let listOcc: ListQualityOccurrencesUseCase
  let delProduct: DeleteProductUseCase
  let delSupplier: DeleteSupplierUseCase
  let delBatch: DeleteBatchUseCase
  const user = randomUUID() as UUID
  const modelId = randomUUID()
  let serial = 0

  const supplier = async (name: string) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
      [id, name]
    )
    return id
  }
  const batch = async (supplierId: string) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-08-01')`,
      [id, supplierId]
    )
    return id
  }
  const product = async (batchId: string, status = 'IN_STOCK') => {
    const id = randomUUID() as UUID
    serial += 1
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 20, 60, $5)`,
      [
        id,
        `0826A-BR-BGO-${String(serial).padStart(3, '0')}`,
        modelId,
        batchId,
        status
      ]
    )
    return id
  }
  const open = (productId: UUID) =>
    openOcc.execute(
      {
        productId,
        reason: QualityReason.DAMAGE,
        origin: QualityOrigin.ARRIVAL
      },
      user
    )
  const count = async (sql: string, args: unknown[] = []) =>
    Number((await ds.query(sql, args))[0].n)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      ShipmentTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    await ds.query(
      `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Brinco', 'brinco', $2, 30, 'x', 'brinco')`,
      [modelId, randomUUID()]
    )
    const occRepo = new QualityOccurrenceTypeOrmRepository(
      ds.getRepository(QualityOccurrenceTypeOrmEntity)
    )
    openOcc = new OpenQualityOccurrenceUseCase(occRepo)
    listOcc = new ListQualityOccurrencesUseCase(occRepo)
    const productRepo = new ProductTypeOrmRepository(
      ds.getRepository(ProductTypeOrmEntity)
    )
    delProduct = new DeleteProductUseCase(productRepo, ds)
    delSupplier = new DeleteSupplierUseCase(
      new SupplierTypeOrmRepository(ds.getRepository(SupplierTypeOrmEntity)),
      ds
    )
    delBatch = new DeleteBatchUseCase(ds as never)
  })
  afterAll(async () => drop?.())

  describe('I1: lote sem fornecedor', () => {
    it('reservar peça de lote com fornecedor inexistente: 422, peça segue IN_STOCK, sem ocorrência', async () => {
      const b = await batch(randomUUID())
      const p = await product(b)
      await expect(open(p)).rejects.toBeInstanceOf(UnprocessableEntityException)
      await expect(open(p)).rejects.toThrow(/fornecedor do lote não existe/)
      expect(
        await count(
          `SELECT count(*) n FROM products WHERE id=$1 AND status='IN_STOCK'`,
          [p]
        )
      ).toBe(1)
      expect(
        await count(
          `SELECT count(*) n FROM quality_occurrences WHERE product_id=$1`,
          [p]
        )
      ).toBe(0)
    })

    it('ocorrência existente cujo fornecedor sumiu continua listada ("Fornecedor removido")', async () => {
      const s = await supplier('Some logo')
      const p = await product(await batch(s))
      const created = await open(p)
      await ds.query(`DELETE FROM suppliers WHERE id=$1`, [s])
      const rows = await listOcc.execute({} as never)
      const found = rows.find((r) => r.id === created.id)
      expect(found?.supplierName).toBe('Fornecedor removido')
    })
  })

  describe('I2: dias da ocorrência fechada', () => {
    it('fechada há muito tempo mantém dias = fechamento - primeiro envio', async () => {
      const s = await supplier('Dias')
      const p = await product(await batch(s))
      const created = await open(p)
      const dispatch = randomUUID()
      await ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by, sent_at, closed_at)
         VALUES ($1, $2, 'CLOSED', $3, timezone('UTC', now()) - interval '100 days', timezone('UTC', now()) - interval '80 days')`,
        [dispatch, s, user]
      )
      await ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at, returned_at)
         VALUES ($1, $2, $3, timezone('UTC', now()) - interval '100 days', timezone('UTC', now()) - interval '80 days')`,
        [randomUUID(), dispatch, created.id]
      )
      await ds.query(
        `UPDATE quality_occurrences SET status='CLOSED', outcome='REBATHED', closed_at = timezone('UTC', now()) - interval '80 days' WHERE id=$1`,
        [created.id]
      )
      const rows = await listOcc.execute({} as never)
      expect(rows.find((r) => r.id === created.id)?.daysAtSupplier).toBe(20)
    })
  })

  describe('I3: excluir com histórico de qualidade', () => {
    it.each(['CANCELLED', 'CLOSED'])(
      'excluir peça com ocorrência %s: 409 claro (não 500)',
      async (status) => {
        const s = await supplier(`P-${status}`)
        const p = await product(await batch(s))
        const created = await open(p)
        await ds.query(`UPDATE quality_occurrences SET status=$2 WHERE id=$1`, [
          created.id,
          status
        ])
        await ds.query(`UPDATE products SET status='IN_STOCK' WHERE id=$1`, [p])
        await expect(delProduct.execute(p)).rejects.toBeInstanceOf(
          ConflictException
        )
        await expect(delProduct.execute(p)).rejects.toThrow(
          /ocorrência de qualidade/
        )
        expect(
          await count(`SELECT count(*) n FROM products WHERE id=$1`, [p])
        ).toBe(1)
      }
    )

    it('excluir lote com peça que teve ocorrência: 409 claro e nada some', async () => {
      const s = await supplier('Lote')
      const b = await batch(s)
      const p = await product(b)
      const other = await product(b)
      const created = await open(p)
      await ds.query(
        `UPDATE quality_occurrences SET status='CANCELLED' WHERE id=$1`,
        [created.id]
      )
      await ds.query(`UPDATE products SET status='IN_STOCK' WHERE id=$1`, [p])
      await expect(delBatch.execute(b)).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(delBatch.execute(b)).rejects.toThrow(
        /ocorrência de qualidade/
      )
      expect(
        await count(`SELECT count(*) n FROM products WHERE id = ANY($1)`, [
          [p, other]
        ])
      ).toBe(2)
    })

    it('excluir fornecedor com remessa: 409 claro', async () => {
      const s = await supplier('Com remessa')
      await ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by) VALUES ($1, $2, 'OPEN', $3)`,
        [randomUUID(), s, user]
      )
      await expect(delSupplier.execute(s)).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(delSupplier.execute(s)).rejects.toThrow(/remessa/)
      expect(
        await count(`SELECT count(*) n FROM suppliers WHERE id=$1`, [s])
      ).toBe(1)
    })

    it('excluir fornecedor com lote cujas peças têm ocorrência: 409 claro', async () => {
      const s = await supplier('Com ocorrência')
      const p = await product(await batch(s))
      await open(p)
      await expect(delSupplier.execute(s)).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(delSupplier.execute(s)).rejects.toThrow(
        /ocorrência de qualidade/
      )
    })

    it('fornecedor sem histórico de qualidade continua podendo ser excluído', async () => {
      const s = await supplier('Limpo')
      await delSupplier.execute(s)
      expect(
        await count(`SELECT count(*) n FROM suppliers WHERE id=$1`, [s])
      ).toBe(0)
    })
  })
})
