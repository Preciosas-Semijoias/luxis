import { Inject, Injectable } from '@nestjs/common'
import { UserPageQueryDto } from '@/modules/user/application/dtos/user-page-query.dto'
import { UserPageResponseDto } from '@/modules/user/application/dtos/user-page-response.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'

@Injectable()
export class GetUserPageUseCase {
  constructor(
    @Inject('UserRepository') private readonly userRepository: UserRepository
  ) {}

  async execute(
    query: UserPageQueryDto,
    requester?: Pick<UserPayload, 'id' | 'role'>
  ): Promise<UserPageResponseDto> {
    // Revendedora só vê a si mesma: não carrega as demais.
    if (requester?.role === Role.RESELLER) {
      const self = await this.userRepository.findById(requester.id)
      return {
        items: self ? [self] : [],
        total: self ? 1 : 0,
        page: 1,
        limit: query.limit ?? 50,
        statusCounts: {}
      }
    }
    // Assistente não vê o e-mail das outras usuárias: nem como filtro nem como ordem (o telefone ela vê).
    const page = await this.userRepository.findPage(query, {
      emailHidden: requester?.role === Role.ASSISTANT
    })
    return {
      items: page.items,
      total: page.total,
      page: query.page ?? 1,
      limit: query.limit ?? 50,
      statusCounts: page.statusCounts
    }
  }
}
