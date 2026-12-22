import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable
} from '@nestjs/common'
import { InventoryService } from '@/modules/inventory/application/services/inventory.service'
import { UUID } from 'crypto'
import { IInventoryOwnershipVerifier } from '@/modules/sale/domain/services/inventory-ownership-verify.interface'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'

@Injectable()
export class InventoryOwnershipVerifierService
  implements IInventoryOwnershipVerifier
{
  constructor(
    @Inject('InventoryService')
    private readonly inventoryService: InventoryService,
    @Inject('ProductRepository')
    private readonly productRepository: ProductRepository
  ) {}

  async verifyOwnership(
    resellerId: UUID,
    productIds: UUID[],
    user: UserPayload
  ): Promise<void> {
    InventoryStock.assertNoDuplicates(productIds)

    const inventory = await this.inventoryService.getInventory(resellerId, user)
    if (!inventory) {
      throw new ForbiddenException(
        'Esta revendedora ainda não possui peças no estoque.'
      )
    }

    const products = await this.productRepository.findManyByIds(productIds)
    const productMap = new Map(products.map((product) => [product.id, product]))

    for (const id of productIds) {
      const product = productMap.get(id)
      if (!product) {
        throw new BadRequestException(
          'Uma das peças informadas não foi encontrada.'
        )
      }
      const serial = product.serialNumber.getValue()
      if (!inventory.hasProduct(id)) {
        throw new ForbiddenException(
          `A peça ${tagOf(serial)} não está no estoque desta revendedora.`
        )
      }
      if (product.status !== ProductStatus.ASSIGNED) {
        throw new ConflictException(
          `A peça ${tagOf(serial)} não está disponível para venda (situação atual: ${InventoryStock.statusLabel(product.status)}).`
        )
      }
    }
  }
}
