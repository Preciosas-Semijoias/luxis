import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'

const LABELS: Record<ProductStatus, string> = {
  [ProductStatus.IN_STOCK]: 'em estoque',
  [ProductStatus.ASSIGNED]: 'com uma revendedora',
  [ProductStatus.SOLD]: 'vendida',
  [ProductStatus.QUARANTINE]: 'em quarentena',
  [ProductStatus.AT_SUPPLIER]: 'no fornecedor',
  [ProductStatus.LOST]: 'perdida'
}

/** Situação da peça em português, para mensagens de erro (nunca o enum cru). */
export function productStatusLabel(status: ProductStatus | string): string {
  return LABELS[status as ProductStatus] ?? 'em outra situação'
}
