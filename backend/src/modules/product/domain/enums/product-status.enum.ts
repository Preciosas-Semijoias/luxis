export enum ProductStatus {
  IN_STOCK = 'IN_STOCK',
  ASSIGNED = 'ASSIGNED',
  SOLD = 'SOLD',
  /** Peça com ocorrência de qualidade aberta, ainda no estoque central. */
  QUARANTINE = 'QUARANTINE',
  /** Peça enviada ao fornecedor numa remessa. */
  AT_SUPPLIER = 'AT_SUPPLIER',
  /** Peça perdida (perda sem solução ou original trocada). */
  LOST = 'LOST'
}
