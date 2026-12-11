import { CreateSaleDto } from '@/modules/sale/application/dtos/create-sale.dto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'

import { UUID } from 'crypto'

/** Extras de uma venda criada a partir de um pedido (chave: productId). */
export interface SaleExtras {
  orderId?: UUID
  appliedPrices?: Map<UUID, string>
}

export interface CreateSaleStrategy {
  execute(
    dto: CreateSaleDto,
    user: UserPayload,
    extras?: SaleExtras
  ): Promise<Sale>
}
