import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import {
  OrdersOptInResponseDto,
  UpdateOrdersOptInDto
} from '@/modules/user/application/dtos/update-orders-opt-in.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

/**
 * A própria revendedora liga/desliga o recebimento de contatos de clientes do
 * site. Ligar sem coordenadas é permitido, mas devolve `hasLocation: false`:
 * sem coordenadas ela não entra no roteamento de pedidos.
 */
@Injectable()
export class UpdateOrdersOptInUseCase {
  constructor(
    @Inject('UserRepository') private readonly userRepo: UserRepository
  ) {}

  async execute(
    dto: UpdateOrdersOptInDto,
    requester: UserPayload
  ): Promise<OrdersOptInResponseDto> {
    if (requester.role !== Role.RESELLER) {
      throw new ForbiddenException('Somente revendedoras usam esta opção')
    }
    const user = await this.userRepo.findById(requester.id)
    if (!user) throw new NotFoundException('User not found')
    if (user.role !== Role.RESELLER) {
      throw new ForbiddenException('Somente revendedoras usam esta opção')
    }
    const updated = await this.userRepo.updateOrdersOptIn(user.id, dto.enabled)
    return {
      ordersOptIn: updated.ordersOptIn ?? false,
      hasLocation: updated.hasLocation()
    }
  }
}
