/** Ciclo de vida da cliente. LEGACY = cadastrada por revendedora (sem conta). */
export enum CustomerStatus {
  LEGACY = 'LEGACY',
  PENDING_PROFILE = 'PENDING_PROFILE',
  ACTIVE = 'ACTIVE',
  DELETED = 'DELETED'
}
