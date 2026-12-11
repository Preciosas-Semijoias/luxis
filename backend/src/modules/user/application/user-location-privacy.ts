import { User } from '@/modules/user/domain/entities/user.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

/**
 * Listas de usuárias: a REVENDEDORA só enxerga a si mesma (nada de e-mail,
 * telefone ou endereço das outras); ASSISTENTE e ADMIN veem todas (a
 * assistente sem endereço residencial e e-mail das outras, mas com o telefone
 * (o suporte pode ligar para a revendedora), ver
 * `redactUserLocation`).
 */
export function scopeUsersFor(
  users: User[],
  requester: Pick<UserPayload, 'id' | 'role'>
): User[] {
  if (requester.role !== Role.RESELLER) return users
  return users.filter((u) => u.id === requester.id)
}

/**
 * Localização e opt-in da revendedora (lat, lng, ordersOptIn, lastOrderAt) só
 * aparecem para a administração e para o próprio usuário. Para os demais, as
 * chaves somem do JSON (valor `undefined`).
 */
export function canSeeUserLocation(
  user: Pick<User, 'id'>,
  requester: Pick<UserPayload, 'id' | 'role'>
): boolean {
  return requester.role === Role.ADMIN || requester.id === user.id
}

export function redactUserLocation(
  user: User,
  requester: Pick<UserPayload, 'id' | 'role'>
): User {
  const hideResidence =
    requester.role === Role.ASSISTANT && requester.id !== user.id
  // A assistente não aprova cadastros (só lê): não precisa do e-mail das outras.
  // O telefone fica visível: é por ele que o suporte liga para a revendedora.
  const hideEmail = hideResidence
  if (canSeeUserLocation(user, requester) && !hideResidence) return user
  const copy = Object.create(Object.getPrototypeOf(user)) as User
  Object.assign(copy, user)
  // A assistante não precisa do endereço residencial das revendedoras.
  if (hideResidence) copy.residence = undefined as unknown as User['residence']
  if (hideEmail) copy.email = undefined as unknown as User['email']
  if (canSeeUserLocation(user, requester)) return copy
  copy.ordersOptIn = undefined
  copy.lat = undefined
  copy.lng = undefined
  copy.lastOrderAt = undefined
  return copy
}

export function redactUsersLocation(
  users: User[],
  requester: Pick<UserPayload, 'id' | 'role'>
): User[] {
  return scopeUsersFor(users, requester).map((u) =>
    redactUserLocation(u, requester)
  )
}
