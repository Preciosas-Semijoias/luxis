import { SaleRepository } from '@/modules/sale/domain/repositories/sale.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Injectable, Inject, ForbiddenException } from '@nestjs/common'
import { UUID } from 'crypto'

@Injectable()
export class DeleteSaleUseCase {
  constructor(
    @Inject('SaleRepository')
    private readonly saleRepository: SaleRepository
  ) {}

  async execute(id: UUID, user: UserPayload): Promise<void> {
    // As regras rodam com a venda travada: uma confirmação concorrente não
    // passa entre a checagem e a exclusão.
    await this.saleRepository.delete(id, (sale) => {
      if (sale.status !== 'PENDING') {
        throw new ForbiddenException('Só dá para excluir vendas pendentes.')
      }
      if (user.role !== Role.ADMIN && sale.resellerId !== user.id) {
        throw new ForbiddenException(
          'You are not authorized to delete this sale'
        )
      }
    })
  }
}
