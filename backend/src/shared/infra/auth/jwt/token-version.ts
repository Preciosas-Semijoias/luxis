import { User } from '@/modules/user/domain/entities/user.entity'

/** Token sem a claim `ver` (emitido antes dela) vale como versão 0. */
export const isCurrentTokenVersion = (
  payload: { ver?: number },
  user: Pick<User, 'tokenVersion'>
): boolean => (payload.ver ?? 0) === (user.tokenVersion ?? 0)
