/** Como o pedido chegou ao destinatário (interno: nunca sai em endpoint público). */
export enum OrderAssignedBy {
  /** A mais próxima com a peça. */
  NEAREST = 'NEAREST',
  /** Empate de distância dentro da faixa: venceu quem recebeu pedido há mais tempo. */
  ROUND_ROBIN = 'ROUND_ROBIN',
  /** Ninguém no raio (ou cliente sem coordenadas): administração. */
  FALLBACK_ADMIN = 'FALLBACK_ADMIN',
  /** Feito no link de catálogo da revendedora: vai para a dona do link. */
  CATALOG_LINK = 'CATALOG_LINK'
}
