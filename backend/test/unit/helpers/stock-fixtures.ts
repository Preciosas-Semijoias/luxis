import { randomUUID, UUID } from 'crypto'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { FakeDataSource, FakeEntityManager } from './fake-entity-manager'

export function makeUser(role: Role): UserPayload {
  return {
    id: randomUUID(),
    email: `${role.toLowerCase()}@preciosas.test`,
    role,
    status: UserStatus.ACTIVE,
    name: role
  }
}

export function makeProductRow(
  serial: string,
  status: ProductStatus,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: randomUUID() as UUID,
    serialNumber: serial,
    modelId: randomUUID(),
    batchId: randomUUID(),
    unitCost: '10.00',
    salePrice: '20.00',
    status,
    ...overrides
  }
}

export function makeWorld() {
  const manager = new FakeEntityManager()
  const dataSource = new FakeDataSource(manager)
  const admin = makeUser(Role.ADMIN)
  const resellerA = makeUser(Role.RESELLER)
  const resellerB = makeUser(Role.RESELLER)

  manager.seed(
    UserTypeOrmEntity,
    [admin, resellerA, resellerB].map((user) => ({
      id: user.id,
      role: user.role
    }))
  )

  const addProduct = (
    serial: string,
    status: ProductStatus,
    inventoryOf?: UserPayload
  ) => {
    const product = makeProductRow(serial, status)
    manager.seed(ProductTypeOrmEntity, [product])
    if (inventoryOf) {
      const inventories = manager.rows(InventoryTypeOrmEntity)
      if (!inventories.some((row) => row.resellerId === inventoryOf.id)) {
        manager.seed(InventoryTypeOrmEntity, [
          { resellerId: inventoryOf.id, productIds: [] }
        ])
      }
      manager.seed(InventoryProductTypeOrmEntity, [
        { resellerId: inventoryOf.id, productId: product.id }
      ])
    }
    return product
  }

  const inventoryIds = (reseller: UserPayload): UUID[] =>
    manager
      .rows(InventoryProductTypeOrmEntity)
      .filter((row) => row.resellerId === reseller.id)
      .map((row) => row.productId)

  const statusOf = (productId: UUID): ProductStatus =>
    manager.rows(ProductTypeOrmEntity).find((row) => row.id === productId)!
      .status

  return {
    manager,
    dataSource,
    admin,
    resellerA,
    resellerB,
    addProduct,
    inventoryIds,
    statusOf
  }
}
