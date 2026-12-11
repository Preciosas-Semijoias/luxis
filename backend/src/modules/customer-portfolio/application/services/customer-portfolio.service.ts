import { CustomerPortfolio } from '@/modules/customer-portfolio/domain/entities/customer-portfolio.entity'
import { ICustomerPortfolioService } from '@/modules/customer-portfolio/domain/services/customer-portfolio.interface'
import { Injectable, Inject } from '@nestjs/common'
import { UUID } from 'crypto'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { CustomerPortfolioRepository } from '@/modules/customer-portfolio/domain/repositories/customer-portfolio.repository'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
@Injectable()
export class CustomerPortfolioService implements ICustomerPortfolioService {
  constructor(
    @Inject('CustomerPortfolioRepository')
    private readonly customerPortfolioRepository: CustomerPortfolioRepository,
    private readonly logger: CustomLogger
  ) {}

  async addCustomersToReseller(
    resellerId: UUID,
    customerIds: UUID[],
    user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Adding customers to reseller ${resellerId} - Requested by user ${user.id}`,
      'CustomerPortfolioService'
    )
    let portfolio =
      await this.customerPortfolioRepository.findByResellerId(resellerId)
    if (!portfolio) {
      this.logger.warn(
        `Portfolio not found for reseller ${resellerId}, não será criado automaticamente pelo handler.`,
        'CustomerPortfolioService'
      )
      return
    }
    for (const id of customerIds) {
      portfolio.addCustomer(id)
    }
    await this.customerPortfolioRepository.save(portfolio)
  }

  async removeCustomersFromReseller(
    resellerId: UUID,
    customerIds: UUID[],
    user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Removing customers from reseller ${resellerId} - Requested by user ${user.id}`,
      'CustomerPortfolioService'
    )
    const portfolio =
      await this.customerPortfolioRepository.findByResellerId(resellerId)
    if (!portfolio) {
      this.logger.warn(
        `Portfolio not found for reseller ${resellerId}`,
        'CustomerPortfolioService'
      )
      return
    }

    for (const id of customerIds) {
      portfolio.removeCustomer(id)
    }

    await this.customerPortfolioRepository.save(portfolio)
  }

  async addCustomerOnSale(resellerId: UUID, customerId: UUID): Promise<void> {
    await this.ensureInPortfolio(resellerId, customerId, 'venda')
  }

  async addCustomerOnOrderHandled(
    resellerId: UUID,
    customerId: UUID
  ): Promise<void> {
    await this.ensureInPortfolio(resellerId, customerId, 'order atendido')
  }

  async countPortfoliosWithCustomer(customerId: UUID): Promise<number> {
    return this.customerPortfolioRepository.countByCustomerId(customerId)
  }

  /**
   * Entrada automática na carteira (venda, pedido atendido): cria a carteira se a
   * revendedora ainda não tem e só grava quando a cliente ainda não está nela.
   */
  private async ensureInPortfolio(
    resellerId: UUID,
    customerId: UUID,
    origem: string
  ): Promise<void> {
    const existing =
      await this.customerPortfolioRepository.findByResellerId(resellerId)
    if (existing?.hasCustomer(customerId)) return
    const portfolio =
      existing ?? new CustomerPortfolio(crypto.randomUUID(), resellerId)
    portfolio.addCustomer(customerId)
    await this.customerPortfolioRepository.save(portfolio)
    this.logger.log(
      `Cliente ${customerId} entrou na carteira de ${resellerId} (${origem})`,
      'CustomerPortfolioService'
    )
  }

  async getPortfolio(
    resellerId: UUID,
    user: UserPayload
  ): Promise<CustomerPortfolio | null> {
    this.logger.log(
      `Getting portfolio for reseller ${resellerId} - Requested by user ${user.id}`,
      'CustomerPortfolioService'
    )
    return this.customerPortfolioRepository.findByResellerId(resellerId)
  }
}
