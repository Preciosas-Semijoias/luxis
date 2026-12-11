import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'

/**
 * Transições manuais válidas: NEW → CONTACTED → CONFIRMED | LOST. CONFIRMED, LOST e
 * EXPIRED são finais (EXPIRED só nasce na rotina diária).
 */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.NEW]: [OrderStatus.CONTACTED],
  [OrderStatus.CONTACTED]: [OrderStatus.CONFIRMED, OrderStatus.LOST],
  [OrderStatus.CONFIRMED]: [],
  [OrderStatus.LOST]: [],
  [OrderStatus.EXPIRED]: []
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false
}

/** Pedido "atendido" (ADR-5): a cliente entra na carteira da revendedora. */
export function isHandledStatus(status: OrderStatus): boolean {
  return status === OrderStatus.CONTACTED || status === OrderStatus.CONFIRMED
}
