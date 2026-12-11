/** Andamento do pedido. EXPIRED só é atribuído pela rotina de retenção. */
export enum OrderStatus {
  NEW = 'NEW',
  CONTACTED = 'CONTACTED',
  CONFIRMED = 'CONFIRMED',
  LOST = 'LOST',
  EXPIRED = 'EXPIRED'
}
