import { randomUUID, UUID } from 'crypto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'

/** 'UserRepository' para os testes HTTP: o JwtStrategy confere a conta. */
export function tokenAccounts() {
  const roles = new Map<UUID, Role>()
  return {
    add(role: Role, id: UUID = randomUUID()) {
      roles.set(id, role)
      return id
    },
    findById: async (id: UUID) => {
      const role = roles.get(id)
      return role ? { id, role, status: UserStatus.ACTIVE } : null
    }
  }
}
