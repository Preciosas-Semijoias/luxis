export type CustomerStatus = 'LEGACY' | 'PENDING_PROFILE' | 'ACTIVE' | 'DELETED'

export const CUSTOMER_STATUSES: readonly CustomerStatus[] = [
  'LEGACY',
  'PENDING_PROFILE',
  'ACTIVE',
  'DELETED'
]

/** Cores do chip (mesmos tokens de badge das outras telas). */
export const customerStatusClass: Record<CustomerStatus, string> = {
  LEGACY: 'bg-badge-6 text-badge-text-6',
  PENDING_PROFILE: 'bg-badge-5 text-badge-text-5',
  ACTIVE: 'bg-badge-4 text-badge-text-4',
  DELETED: 'bg-badge-3 text-badge-text-3'
}

/** Cadastro manual (antiga) não tem conta no site; as demais nasceram dela. */
export function customerOrigin(
  status: CustomerStatus | undefined
): 'site' | 'manual' | undefined {
  if (!status) return undefined
  return status === 'LEGACY' ? 'manual' : 'site'
}
