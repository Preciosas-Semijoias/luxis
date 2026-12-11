import { UpdateSaleStrategy } from '@/modules/sale/application/use-cases/update/strategies/update-sale.strategy'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { SaleRepository } from '@/modules/sale/domain/repositories/sale.repository'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { IInventoryOwnershipVerifier } from '@/modules/sale/domain/services/inventory-ownership-verify.interface'
import { ISalePriceCalculator } from '@/modules/sale/domain/services/sale-price-calculator.interface'
import { UpdateSaleDto } from '@/modules/sale/application/dtos/update-sale.dto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { SaleValidations } from '@/modules/sale/application/services/sale-products.validator'
import { Inject, BadRequestException, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'

export class UpdateSaleAdminStrategy implements UpdateSaleStrategy {
  constructor(
    @Inject('ProductRepository')
    private readonly productRepository: ProductRepository,
    @Inject('SaleRepository')
    private readonly saleRepository: SaleRepository,
    @Inject('SalePriceCalculator')
    private readonly salePriceCalculator: ISalePriceCalculator,
    @Inject('UserRepository')
    private readonly userRepository: UserRepository,
    @Inject('InventoryOwnershipVerifier')
    private readonly inventoryOwnershipVerifier: IInventoryOwnershipVerifier
  ) {}

  async execute(
    id: UUID,
    dto: UpdateSaleDto,
    user: UserPayload
  ): Promise<Sale> {
    let sale = await this.saleRepository.findById(id)
    if (!sale) {
      throw new NotFoundException('Venda não encontrada.')
    }
    if (sale.status !== SaleStatus.PENDING) {
      throw new BadRequestException(
        'Apenas vendas pendentes podem ser editadas.'
      )
    }

    // Vendas de revendedora usam peças do inventário dela; vendas de admin,
    // peças do estoque central.
    const seller = await this.userRepository.findById(sale.resellerId)
    if (seller?.role === Role.RESELLER) {
      await this.inventoryOwnershipVerifier.verifyOwnership(
        sale.resellerId,
        dto.productIds,
        user
      )
    } else {
      await SaleValidations.assertCentralStock(
        this.productRepository,
        dto.productIds
      )
    }

    // Peças que ficam mantêm o preço aplicado; a nova usa o salePrice e a
    // removida perde o dela junto com a linha de sale_products.
    const appliedPrices = new Map(
      [...sale.appliedPrices].filter(([productId]) =>
        dto.productIds.includes(productId)
      )
    )
    const totalAmount = await this.salePriceCalculator.calculateTotal(
      dto.productIds,
      appliedPrices
    )

    sale = new Sale(
      sale.id,
      sale.customerId,
      sale.resellerId,
      dto.productIds,
      sale.saleDate,
      totalAmount,
      sale.paymentMethod,
      sale.numberInstallments,
      sale.status,
      sale.installmentsInterval,
      sale.installmentsPaid,
      sale.getInstallments(),
      sale.orderId,
      appliedPrices
    )

    return this.saleRepository.update(sale)
  }
}
