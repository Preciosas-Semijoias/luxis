import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { CustomerPageQueryDto } from '@/modules/customer/application/dtos/customer-page-query.dto'
import { CustomerPageResponseDto } from '@/modules/customer/application/dtos/customer-page-response.dto'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

import { toCustomerViews } from '@/modules/customer/application/mappers/customer-view.mapper'

@Injectable()
export class GetCustomerPageUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customerRepository: CustomerRepository,
    @Inject('CustomerPortfolioService')
    private readonly customerPortfolioService: CustomerPortfolioService
  ) {}

  async execute(
    query: CustomerPageQueryDto,
    user: UserPayload
  ): Promise<CustomerPageResponseDto> {
    let page
    if (user.role === Role.RESELLER) {
      // A revendedora só vê a própria carteira e as próprias vendas.
      const portfolio = await this.customerPortfolioService.getPortfolio(
        user.id,
        user
      )
      if (!portfolio) throw new NotFoundException('Portfolio not found')
      page = await this.customerRepository.findPage(
        query,
        portfolio.customers,
        user.id
      )
    } else {
      page = await this.customerRepository.findPage(query)
    }
    return {
      items: toCustomerViews(page.items, user.role),
      total: page.total,
      page: query.page ?? 1,
      limit: query.limit ?? 50
    }
  }
}
