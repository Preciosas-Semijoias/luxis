import { ConflictException, UnprocessableEntityException } from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { productStatusLabel } from '@/modules/product/domain/services/product-status-label'

/**
 * Motivos pelos quais uma peça não pode ganhar ocorrência de qualidade agora.
 * Fonte única: `open` recusa com estes motivos e a abertura em lote (item fora
 * do combinado) usa os mesmos para listar as peças ignoradas. A precedência é a
 * ordem desta lista (a primeira que valer ganha).
 */
export const OPEN_BLOCKERS = [
  'ALREADY_OPEN',
  'NOT_IN_STOCK',
  'NO_SUPPLIER',
  'IN_PENDING_SHIPMENT',
  'IN_PENDING_SALE'
] as const
export type OpenBlocker = (typeof OPEN_BLOCKERS)[number]

const blockerKey = Symbol('openBlocker')

/** Erro de `open` (409 ou 422 em pt) que carrega o motivo estruturado. */
export function blockedOccurrenceError(
  blocker: OpenBlocker,
  message: string
): ConflictException | UnprocessableEntityException {
  const error =
    blocker === 'NO_SUPPLIER'
      ? new UnprocessableEntityException(message)
      : new ConflictException(message)
  ;(error as unknown as Record<symbol, OpenBlocker>)[blockerKey] = blocker
  return error
}

/** O motivo de um erro de `open`, ou null se o erro é de outra natureza. */
export function blockerOf(error: unknown): OpenBlocker | null {
  if (error === null || typeof error !== 'object') return null
  return (error as Record<symbol, OpenBlocker | undefined>)[blockerKey] ?? null
}

/** Mensagem em pt de cada motivo (a do NOT_IN_STOCK depende do estado da peça). */
export function openBlockerMessage(
  blocker: OpenBlocker,
  status: ProductStatus
): string {
  switch (blocker) {
    case 'ALREADY_OPEN':
      return 'A peça já tem uma ocorrência aberta'
    case 'NOT_IN_STOCK':
      return `Só peças em estoque podem ter ocorrência de qualidade; esta peça está ${productStatusLabel(status)}.`
    case 'NO_SUPPLIER':
      return 'O fornecedor do lote não existe mais; não dá para enviar a peça em remessa.'
    case 'IN_PENDING_SHIPMENT':
      return 'A peça está num romaneio em andamento; retire-a do romaneio antes de abrir a ocorrência.'
    case 'IN_PENDING_SALE':
      return 'A peça está numa venda pendente; cancele ou ajuste a venda antes de abrir a ocorrência.'
  }
}
