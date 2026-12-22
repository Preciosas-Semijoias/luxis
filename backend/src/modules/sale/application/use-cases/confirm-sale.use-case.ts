import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { DataSource, In } from 'typeorm'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { SaleStatusManager } from '@/modules/sale/domain/services/sale-status-manager.service'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { SaleMapper } from '@/shared/infra/persistence/typeorm/sale/mappers/sale.mapper'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'

@Injectable()
export class ConfirmSaleUseCase {
  constructor(
    @Inject('DataSource')
    private readonly dataSource: DataSource
  ) {}

  async execute(id: UUID, user: UserPayload): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const saleEntity = await manager.findOne(SaleTypeOrmEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' }
      })

      if (!saleEntity) {
        throw new NotFoundException('Venda não encontrada.')
      }

      const saleProductEntities = await manager.find(SaleProductTypeOrmEntity, {
        where: { saleId: saleEntity.id },
        order: { position: 'ASC' }
      })
      const sale = SaleMapper.toDomain(
        saleEntity,
        saleProductEntities.map((saleProduct) => saleProduct.productId)
      )

      if (user.role === Role.RESELLER && sale.resellerId !== user.id) {
        throw new ForbiddenException(
          'Você não tem permissão para confirmar esta venda.'
        )
      }

      if (sale.status !== SaleStatus.PENDING) {
        throw new BadRequestException(
          'Apenas vendas pendentes podem ser confirmadas.'
        )
      }

      const nextStatus =
        sale.numberInstallments.getValue() === 1
          ? SaleStatus.INSTALLMENTS_PAID
          : SaleStatus.INSTALLMENTS_PENDING

      if (!SaleStatusManager.canTransition(sale.status, nextStatus)) {
        throw new BadRequestException('Transição de status inválida.')
      }

      // Vendas de admin saem do estoque central (IN_STOCK); vendas de
      // revendedora saem do inventário dela (ASSIGNED).
      const seller = await manager.findOne(UserTypeOrmEntity, {
        where: { id: sale.resellerId }
      })
      const fromCentralStock = seller?.role === Role.ADMIN

      if (fromCentralStock) {
        InventoryStock.assertNoDuplicates(sale.productIds)
        const products = await InventoryStock.lockProducts(
          manager,
          sale.productIds
        )
        InventoryStock.assertAllExist(sale.productIds, products)
        InventoryStock.assertStatus(
          sale.productIds,
          products,
          ProductStatus.IN_STOCK,
          (serial) =>
            `A peça ${tagOf(serial)} não está mais no estoque central e não pode ser vendida.`
        )
      } else {
        const products = await InventoryStock.assertOwnedAndAssigned(
          manager,
          sale.resellerId,
          sale.productIds,
          { lock: true }
        )
        await InventoryStock.removeFromInventory(
          manager,
          sale.resellerId,
          sale.productIds,
          new Map(
            [...products.values()].map((product) => [product.id, product])
          )
        )
      }

      await manager.update(
        ProductTypeOrmEntity,
        { id: In(sale.productIds) },
        { status: ProductStatus.SOLD }
      )

      if (sale.numberInstallments.getValue() === 1) {
        sale.status = SaleStatus.INSTALLMENTS_PAID
        sale.markInstallmentAsPaid(new Unit(1))
      } else {
        sale.status = SaleStatus.INSTALLMENTS_PENDING
      }

      await manager.save(SaleTypeOrmEntity, SaleMapper.toTypeOrm(sale))
    })
  }
}
