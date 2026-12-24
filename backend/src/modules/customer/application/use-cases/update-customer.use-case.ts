import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { UpdateCustomerDto } from '@/modules/customer/application/dtos/update-customer.dto'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { UUID } from 'crypto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'

import { toCustomerView } from '@/modules/customer/application/mappers/customer-view.mapper'

@Injectable()
export class UpdateCustomerUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customerRepository: CustomerRepository,
    @Inject('CustomerPortfolioService')
    private readonly customerPortfolioService: CustomerPortfolioService
  ) {}

  async execute(
    id: UUID,
    dto: UpdateCustomerDto,
    user: UserPayload
  ): Promise<Customer> {
    // Carteira primeiro, com a mesma resposta para "não existe" e "é de outra
    // carteira": não vaza a existência de clientes alheias.
    const portfolio = await this.customerPortfolioService.getPortfolio(
      user.id,
      user
    )
    if (!portfolio || !portfolio.hasCustomer(id)) {
      throw new NotFoundException('Customer not found')
    }

    const existingCustomer = await this.customerRepository.findById(id)
    if (!existingCustomer) {
      throw new NotFoundException('Customer not found')
    }

    // Cadastro único entre revendedoras: quem tem conta no site cuida dos
    // próprios dados.
    if (user.role === Role.RESELLER && existingCustomer.cognitoSub) {
      throw new ForbiddenException(
        'Esta cliente tem conta no site: só ela altera os próprios dados.'
      )
    }

    // withContact preserva os dados de conta (e-mail, CPF protegido, etc.)
    const updatedCustomer = existingCustomer.withContact(
      dto.name ? new Name(dto.name) : existingCustomer.name,
      dto.phone ? new PhoneNumber(dto.phone) : existingCustomer.phone
    )

    await this.customerRepository.update(updatedCustomer)
    return toCustomerView(updatedCustomer, user.role)
  }
}
