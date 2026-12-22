import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import { BadRequestException, ConflictException } from '@nestjs/common'
import { UUID } from 'crypto'
import { EntityManager, In } from 'typeorm'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'

type ProductLabelSource = { id: UUID; serialNumber?: string }

/**
 * Operações de estoque que precisam rodar dentro de uma transação
 * (EntityManager). A tabela `inventory_products` é a fonte da verdade do
 * inventário de cada revendedora; `inventories.product_ids` é mantida em
 * sincronia apenas por compatibilidade.
 */
export class InventoryStock {
  static label(product: ProductLabelSource | undefined, id: UUID): string {
    return product?.serialNumber ?? id
  }

  static duplicatedIds(ids: UUID[]): UUID[] {
    const seen = new Set<UUID>()
    const duplicated = new Set<UUID>()
    for (const id of ids) {
      if (seen.has(id)) duplicated.add(id)
      seen.add(id)
    }
    return [...duplicated]
  }

  /** Falha se houver ids repetidos. `labels` mapeia id -> número de série. */
  static assertNoDuplicates(
    ids: UUID[],
    labels: Map<UUID, ProductLabelSource> = new Map()
  ): void {
    const duplicated = InventoryStock.duplicatedIds(ids)
    if (duplicated.length > 0) {
      const names = duplicated.map((id) =>
        InventoryStock.label(labels.get(id), id)
      )
      throw new BadRequestException(
        `A peça ${names.join(', ')} foi informada mais de uma vez.`
      )
    }
  }

  /** Carrega as peças travando as linhas para a transação. */
  static async lockProducts(
    manager: EntityManager,
    ids: UUID[]
  ): Promise<Map<UUID, ProductTypeOrmEntity>> {
    if (ids.length === 0) return new Map()
    const entities = await manager.find(ProductTypeOrmEntity, {
      where: { id: In(ids) },
      lock: { mode: 'pessimistic_write' }
    })
    return new Map(entities.map((entity) => [entity.id, entity]))
  }

  /** Carrega as peças sem travar (validações de criação/edição). */
  static async loadProducts(
    manager: EntityManager,
    ids: UUID[]
  ): Promise<Map<UUID, ProductTypeOrmEntity>> {
    if (ids.length === 0) return new Map()
    const entities = await manager.find(ProductTypeOrmEntity, {
      where: { id: In(ids) }
    })
    return new Map(entities.map((entity) => [entity.id, entity]))
  }

  static assertAllExist(
    ids: UUID[],
    products: Map<UUID, ProductTypeOrmEntity>
  ): void {
    const missing = ids.filter((id) => !products.has(id))
    if (missing.length > 0) {
      throw new BadRequestException(
        missing.length === 1
          ? 'Uma das peças informadas não foi encontrada.'
          : `${missing.length} das peças informadas não foram encontradas.`
      )
    }
  }

  static assertStatus(
    ids: UUID[],
    products: Map<UUID, ProductTypeOrmEntity>,
    expected: ProductStatus,
    messageFor: (serial: string) => string
  ): void {
    for (const id of ids) {
      const product = products.get(id)
      if (product && product.status !== expected) {
        throw new ConflictException(messageFor(product.serialNumber))
      }
    }
  }

  static async findInventoryProductIds(
    manager: EntityManager,
    resellerId: UUID,
    productIds: UUID[]
  ): Promise<Set<UUID>> {
    if (productIds.length === 0) return new Set()
    const rows = await manager.find(InventoryProductTypeOrmEntity, {
      where: { resellerId, productId: In(productIds) }
    })
    return new Set(rows.map((row) => row.productId))
  }

  /**
   * Garante que todas as peças existem, estão ASSIGNED e fazem parte do
   * inventário da revendedora (sem repetidas).
   */
  static async assertOwnedAndAssigned(
    manager: EntityManager,
    resellerId: UUID,
    productIds: UUID[],
    options: { lock?: boolean } = {}
  ): Promise<Map<UUID, ProductTypeOrmEntity>> {
    InventoryStock.assertNoDuplicates(productIds)
    const products = options.lock
      ? await InventoryStock.lockProducts(manager, productIds)
      : await InventoryStock.loadProducts(manager, productIds)
    InventoryStock.assertAllExist(productIds, products)
    InventoryStock.assertNoDuplicates(productIds, products)

    const inInventory = await InventoryStock.findInventoryProductIds(
      manager,
      resellerId,
      productIds
    )
    for (const id of productIds) {
      const product = products.get(id) as ProductTypeOrmEntity
      if (!inInventory.has(id)) {
        throw new ConflictException(
          `A peça ${tagOf(product.serialNumber)} não está no estoque desta revendedora.`
        )
      }
      if (product.status !== ProductStatus.ASSIGNED) {
        throw new ConflictException(
          `A peça ${tagOf(product.serialNumber)} não está disponível com a revendedora (situação atual: ${InventoryStock.statusLabel(product.status)}).`
        )
      }
    }
    return products
  }

  static statusLabel(status: ProductStatus): string {
    switch (status) {
      case ProductStatus.IN_STOCK:
        return 'em estoque'
      case ProductStatus.ASSIGNED:
        return 'com a revendedora'
      case ProductStatus.SOLD:
        return 'vendida'
      case ProductStatus.QUARANTINE:
        return 'em quarentena (problema de qualidade)'
      case ProductStatus.AT_SUPPLIER:
        return 'no fornecedor'
      case ProductStatus.LOST:
        return 'perdida'
      default:
        return String(status)
    }
  }

  static async addToInventory(
    manager: EntityManager,
    resellerId: UUID,
    productIds: UUID[]
  ): Promise<void> {
    if (productIds.length === 0) return
    const existing = await manager.findOne(InventoryTypeOrmEntity, {
      where: { resellerId }
    })
    if (!existing) {
      await manager.save(InventoryTypeOrmEntity, {
        resellerId,
        productIds: []
      })
    }
    await manager.save(
      InventoryProductTypeOrmEntity,
      productIds.map((productId) => ({ resellerId, productId }))
    )
    await InventoryStock.syncLegacyArray(manager, resellerId)
  }

  /** Remove do inventário; falha se alguma peça não estiver lá. */
  static async removeFromInventory(
    manager: EntityManager,
    resellerId: UUID,
    productIds: UUID[],
    labels: Map<UUID, ProductLabelSource> = new Map()
  ): Promise<void> {
    if (productIds.length === 0) return
    const present = await InventoryStock.findInventoryProductIds(
      manager,
      resellerId,
      productIds
    )
    const missing = productIds.find((id) => !present.has(id))
    if (missing) {
      throw new ConflictException(
        `A peça ${InventoryStock.label(labels.get(missing), missing)} não está no estoque desta revendedora.`
      )
    }
    await manager.delete(InventoryProductTypeOrmEntity, {
      resellerId,
      productId: In(productIds)
    })
    await InventoryStock.syncLegacyArray(manager, resellerId)
  }

  static async syncLegacyArray(
    manager: EntityManager,
    resellerId: UUID
  ): Promise<void> {
    const rows = await manager.find(InventoryProductTypeOrmEntity, {
      where: { resellerId }
    })
    await manager.update(
      InventoryTypeOrmEntity,
      { resellerId },
      { productIds: rows.map((row) => row.productId) }
    )
  }
}
