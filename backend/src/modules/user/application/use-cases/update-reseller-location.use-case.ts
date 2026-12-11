import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { UpdateResellerLocationDto } from '@/modules/user/application/dtos/update-reseller-location.dto'
import { User } from '@/modules/user/domain/entities/user.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

/** A administração ajusta as coordenadas de uma revendedora (CEP impreciso). */
@Injectable()
export class UpdateResellerLocationUseCase {
  constructor(
    @Inject('UserRepository') private readonly userRepo: UserRepository
  ) {}

  async execute(
    id: UUID,
    dto: UpdateResellerLocationDto,
    requester: UserPayload
  ): Promise<User> {
    if (requester.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Somente a administração ajusta a localização'
      )
    }
    const user = await this.userRepo.findById(id)
    if (!user) throw new NotFoundException('User not found')
    if (user.role !== Role.RESELLER) {
      throw new BadRequestException('O usuário não é uma revendedora')
    }
    return await this.userRepo.updateLocation(id, dto.lat, dto.lng)
  }
}
