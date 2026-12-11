import { UUID } from 'crypto'

export type SaleByResellerIdReturnRawResult = {
  id: UUID
  saleDate: Date
  totalAmount: string
  paymentMethod: string
  numberInstallments: number
  installmentsInterval: number
  installmentsPaid: number
  status: string
  productIds: UUID[]
  /** Preço aplicado por peça (productId -> '150.00'); só as que têm. */
  appliedPrices?: Record<string, string> | null
  customerId: UUID
  customerName: string
  customerPhone: string
}

export type SaleReturnRawResult = SaleByResellerIdReturnRawResult & {
  resellerId: UUID
  resellerName: string
  resellerPhone: string
}
