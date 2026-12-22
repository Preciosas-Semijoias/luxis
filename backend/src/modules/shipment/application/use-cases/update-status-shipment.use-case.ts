import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Shipment } from '@/modules/shipment/domain/entities/shipment.entity'
import { ShipmentStatus } from '@/modules/shipment/domain/enums/shipment-status.enum'
import { ShipmentRepository } from '@/modules/shipment/domain/repositories/shipment.repository'
import { ShipmentStatusManager } from '@/modules/shipment/domain/services/shipment-status-manager.service'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'
import { ShipmentMapper } from '@/shared/infra/persistence/typeorm/shipment/mappers/shipment.mapper'
import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { DataSource, In } from 'typeorm'

@Injectable()
export class UpdateStatusShipmentUseCase {
  constructor(
    @Inject('ShipmentRepository')
    private readonly shipmentRepository: ShipmentRepository,
    @Inject('DataSource')
    private readonly dataSource: DataSource
  ) {}

  // O usuário é mantido na assinatura para auditoria/compatibilidade.
  async execute(
    id: UUID,
    status: ShipmentStatus,
    _user?: UserPayload
  ): Promise<Shipment | null> {
    if (status !== ShipmentStatus.DELIVERED) {
      const shipment = await this.shipmentRepository.findById(id)
      if (!shipment) {
        throw new NotFoundException('Romaneio não encontrado.')
      }
      if (!ShipmentStatusManager.canTransition(shipment.status, status)) {
        throw new BadRequestException(
          'Este romaneio não pode mudar para a situação escolhida.'
        )
      }
      return await this.shipmentRepository.updateStatus(id, status)
    }

    // DELIVERED: peças passam a ASSIGNED e entram no inventário da
    // revendedora, tudo na mesma transação.
    return await this.dataSource.transaction(async (manager) => {
      const shipment = await manager.findOne(ShipmentTypeOrmEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' }
      })
      if (!shipment) {
        throw new NotFoundException('Romaneio não encontrado.')
      }
      if (!ShipmentStatusManager.canTransition(shipment.status, status)) {
        throw new BadRequestException(
          'Este romaneio não pode mudar para a situação escolhida.'
        )
      }

      InventoryStock.assertNoDuplicates(shipment.productIds)
      const products = await InventoryStock.lockProducts(
        manager,
        shipment.productIds
      )
      InventoryStock.assertAllExist(shipment.productIds, products)
      InventoryStock.assertStatus(
        shipment.productIds,
        products,
        ProductStatus.IN_STOCK,
        (serial) =>
          `A peça ${tagOf(serial)} não está mais no estoque central e não pode ser entregue. Edite o romaneio e retire essa peça.`
      )

      await manager.update(
        ProductTypeOrmEntity,
        { id: In(shipment.productIds) },
        { status: ProductStatus.ASSIGNED }
      )
      await InventoryStock.addToInventory(
        manager,
        shipment.resellerId,
        shipment.productIds
      )

      shipment.status = status
      await manager.update(ShipmentTypeOrmEntity, { id }, { status })
      return ShipmentMapper.toDomain(shipment)
    })
  }
}
