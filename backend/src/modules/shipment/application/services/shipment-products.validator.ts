import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import { BadRequestException, ConflictException } from '@nestjs/common'
import { UUID } from 'crypto'
import { EntityManager, In } from 'typeorm'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { ShipmentStatus } from '@/modules/shipment/domain/enums/shipment-status.enum'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

const OPEN_SHIPMENT_STATUS = [ShipmentStatus.PENDING, ShipmentStatus.APPROVED]

export class ShipmentValidations {
  static async assertResellerExists(
    manager: EntityManager,
    resellerId: UUID
  ): Promise<void> {
    const reseller = await manager.findOne(UserTypeOrmEntity, {
      where: { id: resellerId }
    })
    if (!reseller || reseller.role !== Role.RESELLER) {
      throw new BadRequestException('Revendedora não encontrada.')
    }
  }

  /**
   * Peças existem, estão no estoque central (IN_STOCK), não se repetem e não
   * estão em outro romaneio pendente/aprovado.
   */
  static async assertProductsShippable(
    manager: EntityManager,
    productIds: UUID[],
    currentShipmentId?: UUID
  ): Promise<void> {
    if (productIds.length === 0) {
      throw new BadRequestException('Selecione pelo menos uma peça.')
    }
    InventoryStock.assertNoDuplicates(productIds)
    const products = await InventoryStock.loadProducts(manager, productIds)
    InventoryStock.assertAllExist(productIds, products)
    InventoryStock.assertStatus(
      productIds,
      products,
      ProductStatus.IN_STOCK,
      (serial) =>
        `A peça ${tagOf(serial)} não está no estoque central e não pode ser enviada.`
    )

    const openShipments = await manager.find(ShipmentTypeOrmEntity, {
      where: { status: In(OPEN_SHIPMENT_STATUS) }
    })
    const wanted = new Set(productIds)
    for (const shipment of openShipments) {
      if (shipment.id === currentShipmentId) continue
      const clash = shipment.productIds.find((id) => wanted.has(id))
      if (clash) {
        throw new ConflictException(
          `A peça ${InventoryStock.label(products.get(clash), clash)} já está em outro romaneio em andamento.`
        )
      }
    }
  }
}
