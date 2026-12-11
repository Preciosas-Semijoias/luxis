import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { UUID } from 'crypto'
import { ICustomerPortfolioService } from '@/modules/customer-portfolio/domain/services/customer-portfolio.interface'
import { CustomerDeletedEvent } from '@/modules/customer/domain/events/customer-deleted.event'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { EventDispatcher } from '@/shared/events/event-dispatcher'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

/**
 * Tira a cliente da carteira de `fromResellerId`. A carteira é N:N: remover da
 * carteira de uma revendedora NUNCA afeta a das outras. A linha da cliente só é
 * apagada quando era um cadastro manual (LEGACY, sem conta no site) e nenhuma
 * outra carteira a mantém.
 */
@Injectable()
export class DeleteCustomerUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customerRepository: CustomerRepository,
    @Inject('CustomerPortfolioService')
    private readonly customerPortfolioService: ICustomerPortfolioService,
    private readonly eventDispatcher: EventDispatcher
  ) {}

  async execute(
    id: UUID,
    fromResellerId: UUID,
    user: UserPayload
  ): Promise<void> {
    // Revendedora só mexe na própria carteira.
    if (user.role === Role.RESELLER && fromResellerId !== user.id) {
      throw new ForbiddenException(
        'Você só pode remover clientes da sua própria carteira.'
      )
    }

    // Mesma resposta para "não existe" e "não está na carteira": sem vazar existência.
    const portfolio = await this.customerPortfolioService.getPortfolio(
      fromResellerId,
      user
    )
    if (!portfolio || !portfolio.hasCustomer(id)) {
      throw new NotFoundException('Customer not found')
    }
    const customer = await this.customerRepository.findById(id)
    if (!customer) {
      throw new NotFoundException('Customer not found')
    }

    await this.eventDispatcher.dispatch(
      new CustomerDeletedEvent(id, fromResellerId, user)
    )

    const holders =
      await this.customerPortfolioService.countPortfoliosWithCustomer(id)
    // Cliente com venda fica (a FK de `sales` também impede apagar): registro financeiro.
    if (
      holders === 0 &&
      customer.status === CustomerStatus.LEGACY &&
      !(await this.customerRepository.hasSales(id))
    ) {
      await this.customerRepository.delete(id)
    }
  }
}
