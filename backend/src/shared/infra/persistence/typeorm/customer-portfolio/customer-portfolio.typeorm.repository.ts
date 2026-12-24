import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, In, Repository } from 'typeorm'
import { CustomerPortfolio } from '@/modules/customer-portfolio/domain/entities/customer-portfolio.entity'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { CustomerPortfolioCustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio-customer.typeorm.entity'
import { UUID } from 'crypto'

@Injectable()
export class CustomerPortfolioTypeOrmRepository {
  constructor(
    @InjectRepository(CustomerPortfolioTypeOrmEntity)
    private readonly repository: Repository<CustomerPortfolioTypeOrmEntity>,
    private readonly dataSource: DataSource
  ) {}

  async save(portfolio: CustomerPortfolio): Promise<void> {
    let entity = await this.repository.findOne({ where: { id: portfolio.id } })
    if (!entity) {
      entity = new CustomerPortfolioTypeOrmEntity()
      entity.id = portfolio.id
      entity.resellerId = portfolio.resellerId
    }
    entity.customerIds = portfolio.customers

    await this.dataSource.transaction(async (manager) => {
      await manager.save(CustomerPortfolioTypeOrmEntity, entity)
      // Só a diferença: apagar e regravar tudo encheria o histórico de ruído.
      const portfolioId = portfolio.id
      const current = await manager.find(
        CustomerPortfolioCustomerTypeOrmEntity,
        {
          where: { portfolioId }
        }
      )
      const had = new Set(current.map((row) => row.customerId))
      const wanted = new Set(portfolio.customers)
      const removed = [...had].filter((id) => !wanted.has(id))
      const added = [...wanted].filter((id) => !had.has(id))
      if (removed.length > 0) {
        await manager.delete(CustomerPortfolioCustomerTypeOrmEntity, {
          portfolioId,
          customerId: In(removed)
        })
      }
      if (added.length > 0) {
        await manager.save(
          CustomerPortfolioCustomerTypeOrmEntity,
          added.map((customerId) => ({ portfolioId, customerId }))
        )
      }
    })
  }

  async findByResellerId(resellerId: UUID): Promise<CustomerPortfolio | null> {
    const entity = await this.repository.findOne({
      where: { resellerId }
    })

    if (!entity) return null

    const customerIds = await this.findCustomerIdsByPortfolioId(entity.id)

    return new CustomerPortfolio(
      entity.id,
      entity.resellerId,
      new Set(customerIds)
    )
  }

  async countByCustomerId(customerId: UUID): Promise<number> {
    return this.dataSource
      .getRepository(CustomerPortfolioCustomerTypeOrmEntity)
      .count({ where: { customerId } })
  }

  async deleteByResellerId(resellerId: UUID): Promise<void> {
    const entity = await this.repository.findOne({ where: { resellerId } })
    if (!entity) return

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(CustomerPortfolioCustomerTypeOrmEntity, {
        portfolioId: entity.id
      })
      await manager.delete(CustomerPortfolioTypeOrmEntity, { resellerId })
    })
  }

  private async findCustomerIdsByPortfolioId(
    portfolioId: UUID
  ): Promise<UUID[]> {
    const portfolioCustomerRepository = this.dataSource.getRepository(
      CustomerPortfolioCustomerTypeOrmEntity
    )
    const portfolioCustomers = await portfolioCustomerRepository.find({
      where: { portfolioId },
      order: { assignedAt: 'ASC' }
    })

    return portfolioCustomers.map(
      (portfolioCustomer) => portfolioCustomer.customerId
    )
  }
}
