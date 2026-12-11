import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { GetAvailableProductsToSellUseCase } from '@/modules/sale/application/use-cases/get-available-products-to-sell.use-case'
import { ShipmentValidations } from '@/modules/shipment/application/services/shipment-products.validator'
import { GetUserProductsUseCase } from '@/modules/user/application/use-cases/get-user-products.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { CategoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/category/category.typeorm.repository'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { InventoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

/**
 * Comportamento (Postgres real) dos caminhos que a revendedora alcança, com
 * peças em QUARANTINE/AT_SUPPLIER/LOST. Já cobertos pela Task 1, sem duplicar:
 *  - inventário atual, estoque parado e maior tempo (revendedora): integration/quality/status-isolation.spec.ts
 *  - findByStatus(IN_STOCK) e findManyByIds([ASSIGNED]) reais: idem (Repositório de peças)
 *  - romaneio/venda/devolução com manager em memória: unit/quality/status-isolation.spec.ts
 * Aqui: casos de uso e validadores contra o banco.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/reseller-visibility --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

const OUT = [
  ProductStatus.QUARANTINE,
  ProductStatus.AT_SUPPLIER,
  ProductStatus.LOST
]

d('Visibilidade para a revendedora (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const categoryId = randomUUID()
  const supplierId = randomUUID()
  const batchId = randomUUID()
  const resellerId = randomUUID() as UUID
  const modelId = randomUUID()
  const ids: Record<string, UUID> = {}
  const serialOf: Record<string, string> = {}
  let n = 0

  const piece = async (label: string, status: string, inventory: boolean) => {
    const id = randomUUID() as UUID
    ids[label] = id
    serialOf[label] = `0126A-AA-AAA-${String(++n).padStart(3, '0')}`
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, 30, $5, '2020-01-01')`,
      [id, serialOf[label], modelId, batchId, status]
    )
    if (inventory) {
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [resellerId, id]
      )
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
      SaleTypeOrmEntity,
      CustomerTypeOrmEntity,
      InventoryProductTypeOrmEntity,
      InventoryTypeOrmEntity,
      UserTypeOrmEntity,
      SupplierTypeOrmEntity,
      ReturnTypeOrmEntity,
      ShipmentTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'F', '11999999999')`,
      [supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
      [batchId, supplierId]
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in, lat, lng)
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE', true, -23.5, -46.6)`,
      [resellerId, `${resellerId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO inventories (reseller_id, product_ids) VALUES ($1, '{}')`,
      [resellerId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at, status)
       VALUES ($1, 'Modelo', $2, 10, 'http://x/y.jpg', 'modelo', now() - interval '1 day', 'ACTIVE')`,
      [modelId, categoryId]
    )
    // Com a revendedora: uma vendável e uma de cada estado fora do estoque
    // (como se tivessem "vazado" para o inventário dela).
    await piece('R_ASSIGNED', ProductStatus.ASSIGNED, true)
    for (const s of OUT) await piece(`R_${s}`, s, true)
    // No estoque central: uma vendável e uma de cada estado fora.
    await piece('C_IN_STOCK', ProductStatus.IN_STOCK, false)
    for (const s of OUT) await piece(`C_${s}`, s, false)
  })
  afterAll(async () => drop?.())

  const productRepo = () =>
    new ProductTypeOrmRepository(ds.getRepository(ProductTypeOrmEntity))
  const availableUseCase = () =>
    new GetAvailableProductsToSellUseCase(
      productRepo(),
      new InventoryTypeOrmRepository(
        ds.getRepository(InventoryTypeOrmEntity),
        ds
      ),
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      ),
      new CategoryTypeOrmRepository(ds.getRepository(CategoryTypeOrmEntity))
    )
  const serialsIn = (json: unknown) =>
    Object.entries(serialOf)
      .filter(([, serial]) => JSON.stringify(json).includes(serial))
      .map(([label]) => label)
      .sort()

  it('seleção de peças para venda (revendedora): só a ASSIGNED', async () => {
    const res = await availableUseCase().execute({
      id: resellerId,
      role: Role.RESELLER
    } as never)
    expect(serialsIn(res)).toEqual(['R_ASSIGNED'])
  })

  it('seleção de peças para venda (admin): só a IN_STOCK', async () => {
    const res = await availableUseCase().execute({
      id: randomUUID(),
      role: Role.ADMIN
    } as never)
    expect(serialsIn(res)).toEqual(['C_IN_STOCK'])
  })

  it('romaneio (validador real no banco): só a IN_STOCK pode ser enviada', async () => {
    await expect(
      ShipmentValidations.assertProductsShippable(ds.manager, [ids.C_IN_STOCK])
    ).resolves.toBeUndefined()
    for (const s of OUT) {
      await expect(
        ShipmentValidations.assertProductsShippable(ds.manager, [ids[`C_${s}`]])
      ).rejects.toThrow('não está no estoque central')
    }
  })

  it('venda/devolução da revendedora (validador real): só a ASSIGNED passa', async () => {
    await expect(
      InventoryStock.assertOwnedAndAssigned(ds.manager, resellerId, [
        ids.R_ASSIGNED
      ])
    ).resolves.toBeDefined()
    for (const s of OUT) {
      await expect(
        InventoryStock.assertOwnedAndAssigned(ds.manager, resellerId, [
          ids[`R_${s}`]
        ])
      ).rejects.toThrow('não está disponível com a revendedora')
    }
  })

  it('estoque da revendedora (GET users/:id/products): não lista peça fora do estoque', async () => {
    const useCase = new GetUserProductsUseCase(
      {
        findById: async () => ({ id: resellerId, role: Role.RESELLER })
      } as never,
      {
        getInventory: async () => ({
          products: Object.entries(ids)
            .filter(([label]) => label.startsWith('R_'))
            .map(([, id]) => id)
        })
      } as never,
      productRepo(),
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      )
    )
    const res = await useCase.execute(resellerId, {
      id: resellerId,
      role: Role.RESELLER
    } as never)
    expect(serialsIn(res)).toEqual(['R_ASSIGNED'])
  })
})
