import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { GetInventoryByIdUseCase } from '@/modules/inventory/application/use-cases/get-inventory-by-id.use-case'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { ProductMeasuredWeightReader } from '@/modules/product/application/services/product-measured-weight.reader'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { addBatch, addModel, addProduct, addSupplier } from './specs-fixture'

/**
 * Peça com peso próprio gravado: nenhum caminho de Product de domínio (usado
 * pelas respostas de revendedora, venda, romaneio, devolução...) pode carregá-lo.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/measured-weight-leak --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Peso por peça não vaza pelo Product de domínio (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: ProductTypeOrmRepository
  let batch: UUID
  let model: UUID
  let pid: UUID
  const reseller = randomUUID() as UUID

  const clean = (value: unknown) => {
    const json = JSON.stringify(value)
    expect(json).not.toContain('measuredWeightG')
    expect(json).not.toContain('measured_weight_g')
    expect(json).not.toContain('2.357')
    for (const k of ['agreed', 'reportRef', 'declared']) {
      expect(json).not.toContain(k)
    }
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      CategoryTypeOrmEntity,
      BatchTypeOrmEntity,
      SupplierTypeOrmEntity,
      InventoryProductTypeOrmEntity,
      InventoryTypeOrmEntity,
      UserTypeOrmEntity,
      SaleTypeOrmEntity,
      CustomerTypeOrmEntity,
      ReturnTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    repo = new ProductTypeOrmRepository(ds.getRepository(ProductTypeOrmEntity))
    const supplier = await addSupplier(ds)
    batch = await addBatch(ds, supplier)
    model = await addModel(ds)
    pid = await addProduct(ds, batch, model, ProductStatus.IN_STOCK, 2.357)
  })
  afterAll(async () => drop?.())

  it('todos os métodos de ProductRepository que devolvem Product vêm sem o peso', async () => {
    clean(await repo.findById(pid))
    clean(await repo.findManyByIds([pid]))
    clean(await repo.findByBatchId(batch))
    clean(await repo.findByBatchIds([batch]))
    clean(await repo.findByStatus(ProductStatus.IN_STOCK))
    clean(await repo.findPage({} as never))
    clean(await repo.updateStatus(pid, ProductStatus.IN_STOCK))
  })

  it('GET /inventory/:id (caso de uso real, revendedora) não devolve o peso', async () => {
    const uc = new GetInventoryByIdUseCase(
      {
        getInventory: async () => ({ resellerId: reseller, products: [pid] })
      } as never,
      repo,
      { findManyByIds: async () => [] } as never,
      { findById: async () => ({ name: { getValue: () => 'R' } }) } as never
    )
    clean(
      await uc.execute(reseller, { id: reseller, role: Role.RESELLER } as never)
    )
  })

  it('o leitor de staff devolve o peso das peças pedidas (uma consulta)', async () => {
    const other = await addProduct(ds, batch, model)
    const weights = await new ProductMeasuredWeightReader(ds).byIds([
      pid,
      other
    ])
    expect(weights.get(pid)).toBe('2.357')
    expect(weights.get(other)).toBeNull()
  })
})
