import { Injectable, Inject, Logger } from '@nestjs/common'
import { CreateSaleDto } from '@/modules/sale/application/dtos/create-sale.dto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { SaleRepository } from '@/modules/sale/domain/repositories/sale.repository'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { CustomerPortfolioRepository } from '@/modules/customer-portfolio/domain/repositories/customer-portfolio.repository'
import { ICustomerPortfolioService } from '@/modules/customer-portfolio/domain/services/customer-portfolio.interface'
import {
  CreateSaleStrategy,
  SaleExtras
} from '@/modules/sale/application/use-cases/create/strategies/create-sale.strategy'
import { ISalePriceCalculator } from '@/modules/sale/domain/services/sale-price-calculator.interface'
import { IInventoryOwnershipVerifier } from '@/modules/sale/domain/services/inventory-ownership-verify.interface'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { SaleValidations } from '@/modules/sale/application/services/sale-products.validator'

@Injectable()
export class CreateSaleResellerStrategy implements CreateSaleStrategy {
  private readonly logger = new Logger(CreateSaleResellerStrategy.name)

  constructor(
    @Inject('SaleRepository')
    private readonly saleRepository: SaleRepository,
    @Inject('SalePriceCalculator')
    private readonly salePriceCalculator: ISalePriceCalculator,
    @Inject('InventoryOwnershipVerifier')
    private readonly inventoryOwnershipVerifier: IInventoryOwnershipVerifier,
    @Inject('CustomerRepository')
    private readonly customerRepository: CustomerRepository,
    @Inject('CustomerPortfolioRepository')
    private readonly customerPortfolioRepository: CustomerPortfolioRepository,
    @Inject('CustomerPortfolioService')
    private readonly customerPortfolioService: ICustomerPortfolioService
  ) {}

  async execute(
    dto: CreateSaleDto,
    user: UserPayload,
    extras?: SaleExtras
  ): Promise<Sale> {
    await this.inventoryOwnershipVerifier.verifyOwnership(
      user.id,
      dto.productIds,
      user
    )
    await SaleValidations.assertCustomerInPortfolio(
      this.customerPortfolioRepository,
      this.customerRepository,
      user.id,
      dto.customerId
    )

    const appliedPrices = extras?.appliedPrices ?? new Map()
    const totalAmount = await this.salePriceCalculator.calculateTotal(
      dto.productIds,
      appliedPrices
    )

    const sale = new Sale(
      crypto.randomUUID(),
      dto.customerId,
      user.id,
      dto.productIds,
      dto.saleDate,
      totalAmount,
      dto.paymentMethod,
      new Unit(dto.numberInstallments),
      SaleStatus.PENDING,
      new Unit(dto.installmentsInterval),
      undefined,
      undefined,
      extras?.orderId ?? null,
      appliedPrices
    )

    const created = await this.saleRepository.create(sale)
    // Entrada na carteira por venda (idempotente). Hoje a cliente já precisa estar
    // na carteira para vender; o gancho mantém a regra se esse portão for relaxado.
    // Pós-commit: se falhar, a venda já existe; não pode derrubar a criação (o
    // pedido de origem seria revertido e ficaria uma venda órfã). A cliente já
    // está na carteira (assertCustomerInPortfolio acima).
    try {
      await this.customerPortfolioService.addCustomerOnSale(
        user.id,
        dto.customerId
      )
    } catch (error) {
      this.logger.error(
        `addCustomerOnSale falhou após gravar a venda ${created.id}`,
        error instanceof Error ? error.stack : String(error)
      )
    }
    return created
  }
}
