import { BadRequestException, ConflictException } from '@nestjs/common'
import { UUID } from 'crypto'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'

/** Preços aplicados das peças que continuam na venda. */
export function keptAppliedPrices(
  sale: Sale,
  productIds: UUID[]
): Map<UUID, string> {
  return new Map(
    [...sale.appliedPrices].filter(([productId]) =>
      productIds.includes(productId)
    )
  )
}

/**
 * Monta a venda editada sobre o estado relido com a linha travada. `totalAmount`
 * foi calculado antes da trava: se os preços aplicados mudaram no meio, recusa.
 */
export function rebuildPendingSale(
  current: Sale,
  productIds: UUID[],
  pricedWith: Map<UUID, string>,
  totalAmount: Currency
): Sale {
  if (current.status !== SaleStatus.PENDING) {
    throw new BadRequestException('Apenas vendas pendentes podem ser editadas.')
  }

  const appliedPrices = keptAppliedPrices(current, productIds)
  if (
    appliedPrices.size !== pricedWith.size ||
    [...appliedPrices].some(([id, price]) => pricedWith.get(id) !== price)
  ) {
    throw new ConflictException(
      'A venda mudou enquanto era editada. Tente de novo.'
    )
  }

  return new Sale(
    current.id,
    current.customerId,
    current.resellerId,
    productIds,
    current.saleDate,
    totalAmount,
    current.paymentMethod,
    current.numberInstallments,
    current.status,
    current.installmentsInterval,
    current.installmentsPaid,
    current.getInstallments(),
    current.orderId,
    appliedPrices
  )
}
