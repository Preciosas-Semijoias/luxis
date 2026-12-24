import { UserPageQueryDto } from '@/modules/user/application/dtos/user-page-query.dto'
import { User } from '@/modules/user/domain/entities/user.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Email } from '@/shared/common/value-object/email.vo'
import { UUID } from 'crypto'

export type UserPage = {
  items: User[]
  total: number
  statusCounts: Record<string, number>
}

export abstract class UserRepository {
  /** `emailHidden`: busca e ordenação ignoram o e-mail (assistente). */
  abstract findPage(
    query: UserPageQueryDto,
    options?: { emailHidden?: boolean }
  ): Promise<UserPage>
  abstract findAll(): Promise<User[]>
  abstract findAllPending(): Promise<User[]>
  abstract findById(id: UUID): Promise<User | null>
  abstract findByEmail(email: Email): Promise<User | null>
  abstract create(user: User): Promise<User>
  abstract update(user: User): Promise<User>
  /** Sobe a versão do token (encerra as sessões) e devolve a nova. */
  abstract bumpTokenVersion(id: UUID): Promise<number>
  abstract updateRole(id: UUID, role: Role, status?: UserStatus): Promise<User>
  abstract updateStatus(id: UUID, status: UserStatus): Promise<User>
  /** Grava só as coordenadas (grosseiras); nulas = sem localização. */
  abstract updateLocation(
    id: UUID,
    lat: number | null,
    lng: number | null
  ): Promise<User>
  abstract updateOrdersOptIn(id: UUID, enabled: boolean): Promise<User>
  abstract delete(id: UUID): Promise<void>
  abstract disable(id: UUID): Promise<User>
  abstract findManyByIds(ids: UUID[]): Promise<User[]>
}
