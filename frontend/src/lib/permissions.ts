/**
 * Espelho no front das regras CASL do backend
 * (backend/src/shared/infra/auth/casl/rules/*.rules.ts).
 *
 * Serve só para esconder/desabilitar na UI o que o backend negaria (403).
 * A autorização de verdade continua sendo a do backend: se uma regra mudar
 * lá, atualize a tabela abaixo.
 */

export type AppRole = 'ADMIN' | 'ASSISTANT' | 'RESELLER' | 'UNASSIGNED'

export type Action = 'read' | 'create' | 'update' | 'delete'

export type Subject =
  | 'supplier'
  | 'category'
  | 'model'
  | 'batch'
  | 'product'
  | 'shipment'
  | 'sale'
  | 'return'
  | 'transfer'
  | 'customer'
  | 'inventory'
  | 'user'
  | 'passwordReset'
  | 'adminKpi'
  | 'quality'
  | 'qualityCost'
  | 'specs'

const ALL: Action[] = ['read', 'create', 'update', 'delete']

type Matrix = Record<Subject, Partial<Record<AppRole, Action[]>>>

const matrix: Matrix = {
  supplier: { ADMIN: ALL, ASSISTANT: ['read'] },
  category: { ADMIN: ALL, ASSISTANT: ['read'], RESELLER: ['read'] },
  model: {
    ADMIN: ALL,
    ASSISTANT: ['read', 'create', 'update'],
    RESELLER: ['read']
  },
  batch: { ADMIN: ALL, ASSISTANT: ['read'] },
  product: { ADMIN: ALL, ASSISTANT: ['read', 'update'], RESELLER: ['read'] },
  shipment: { ADMIN: ALL, ASSISTANT: ['read'], RESELLER: ['read'] },
  sale: {
    ADMIN: ALL,
    ASSISTANT: ['read'],
    RESELLER: ['read', 'create', 'update', 'delete']
  },
  return: { ADMIN: ALL, ASSISTANT: ['read'], RESELLER: ['read', 'create'] },
  transfer: { ADMIN: ALL, ASSISTANT: ['read'], RESELLER: ['read', 'create'] },
  customer: {
    ADMIN: ALL,
    ASSISTANT: ['read'],
    RESELLER: ['read', 'create', 'update']
  },
  inventory: { ADMIN: ALL, ASSISTANT: ['read'], RESELLER: ['read'] },
  user: {
    ADMIN: ALL,
    ASSISTANT: ['read', 'create'],
    RESELLER: ['read', 'update'],
    UNASSIGNED: ['create']
  },
  passwordReset: { ADMIN: ['read', 'update', 'delete'] },
  adminKpi: { ADMIN: ALL },
  // Ocorrências, remessas e visão por fornecedor: revendedora nunca (403 no backend).
  quality: { ADMIN: ALL, ASSISTANT: ALL },
  // Custo com o fornecedor (rebanho, reembolso, perda): a spec libera para quem
  // gerencia qualidade (ADMIN e ASSISTANT) e nunca para revendedora nem site.
  // Regra de exibição na UI; o backend só entrega essas rotas a quem tem 'quality'.
  qualityCost: { ADMIN: ['read'], ASSISTANT: ['read'] },
  // Combinado por fornecedor, conferência da chegada e comparação: mesmo
  // conjunto da Qualidade (ManageQualityPolicy); revendedora e site nunca.
  specs: { ADMIN: ALL, ASSISTANT: ALL }
}

export function can(
  role: AppRole | string | null | undefined,
  action: Action,
  subject: Subject
): boolean {
  if (!role) return false
  return matrix[subject][role as AppRole]?.includes(action) ?? false
}

/** Papéis que entram na área /home. */
export function isAdminAreaRole(role: string | null | undefined) {
  return role === 'ADMIN' || role === 'ASSISTANT'
}

/**
 * Romaneio, devolução e transferência só podem ser editados ou excluídos
 * enquanto estão PENDENTES (regra do backend).
 */
export function isEditableStatus(status: string | null | undefined) {
  return status === 'PENDING'
}
