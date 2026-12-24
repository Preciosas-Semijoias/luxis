import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, In, Repository } from 'typeorm'
import { Inventory } from '@/modules/inventory/domain/entities/inventory.entity'
import { InventoryRepository } from '@/modules/inventory/domain/repositories/inventory.repository'
import { InventoryMapper } from '@/shared/infra/persistence/typeorm/inventory/mappers/inventory.mapper'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { UUID } from 'crypto'

@Injectable()
export class InventoryTypeOrmRepository implements InventoryRepository {
  constructor(
    @InjectRepository(InventoryTypeOrmEntity)
    private readonly repository: Repository<InventoryTypeOrmEntity>,
    private readonly dataSource: DataSource
  ) {}

  async findByResellerId(resellerId: UUID): Promise<Inventory | null> {
    const entity = await this.repository.findOne({ where: { resellerId } })
    if (!entity) return null
    const productIds = await this.findProductIdsByResellerId(resellerId)
    return InventoryMapper.toDomain(entity, productIds)
  }

  async save(inventory: Inventory): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const entity = InventoryMapper.toTypeOrm(inventory)
      await manager.save(InventoryTypeOrmEntity, entity)
      // Só a diferença: apagar e regravar tudo encheria o histórico de ruído.
      const { resellerId } = inventory
      const current = await manager.find(InventoryProductTypeOrmEntity, {
        where: { resellerId }
      })
      const had = new Set(current.map((row) => row.productId))
      const wanted = new Set(inventory.products)
      const removed = [...had].filter((id) => !wanted.has(id))
      const added = [...wanted].filter((id) => !had.has(id))
      if (removed.length > 0) {
        await manager.delete(InventoryProductTypeOrmEntity, {
          resellerId,
          productId: In(removed)
        })
      }
      if (added.length > 0) {
        await manager.save(
          InventoryProductTypeOrmEntity,
          added.map((productId) => ({ resellerId, productId }))
        )
      }
    })
  }

  private async findProductIdsByResellerId(resellerId: UUID): Promise<UUID[]> {
    const inventoryProductRepository = this.dataSource.getRepository(
      InventoryProductTypeOrmEntity
    )
    const inventoryProducts = await inventoryProductRepository.find({
      where: { resellerId },
      order: { assignedAt: 'ASC' }
    })

    return inventoryProducts.map(
      (inventoryProduct) => inventoryProduct.productId
    )
  }
}
