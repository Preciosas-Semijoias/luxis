import { PasswordResetRequest } from '@/modules/auth/domain/entities/password-reset-request.entity'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { UUID } from 'crypto'

export interface PasswordResetRequestRepository {
  create(request: PasswordResetRequest): Promise<PasswordResetRequest>
  findById(id: string): Promise<PasswordResetRequest | null>
  findByToken(token: string): Promise<PasswordResetRequest | null>
  findAll(): Promise<PasswordResetRequest[]>
  findByStatus(
    status: PasswordResetRequestStatus
  ): Promise<PasswordResetRequest[]>
  update(request: PasswordResetRequest): Promise<PasswordResetRequest>
  delete(id: string): Promise<void>
  /** Encerra (REJECTED) os pedidos PENDING e APPROVED da pessoa. */
  closeOpenByUserId(userId: UUID): Promise<void>
}
