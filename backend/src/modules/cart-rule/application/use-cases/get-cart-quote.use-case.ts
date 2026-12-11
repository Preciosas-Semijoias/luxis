import { Inject, Injectable } from '@nestjs/common'
import type { UUID } from 'crypto'
import {
  CartQuoteDto,
  CartQuoteRequestDto
} from '@/modules/cart-rule/application/dtos/cart-quote.dto'
import { cartHintMessage } from '@/modules/cart-rule/domain/services/cart-hint-message'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { sumCartItems } from '@/modules/order/domain/services/sum-cart-items'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import {
  PRICING_SERVICE,
  type CartLine
} from '@/modules/pricing/domain/pricing.types'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'

/**
 * Cotação pública do carrinho: o mesmo cálculo do checkout, sem gravar nada.
 * Anônima é permitida; cliente logada (perfil ativo) habilita primeira compra e
 * regras exclusivas. Slug inexistente ou indisponível vai para `unavailable`.
 */
@Injectable()
export class GetCartQuoteUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customers: CustomerRepository,
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'quoteCart'>
  ) {}

  async execute(
    principal: CustomerPrincipal | undefined,
    dto: CartQuoteRequestDto
  ): Promise<CartQuoteDto> {
    const wanted = sumCartItems(dto.items)
    const customerId = await this.customerId(principal)
    const models = await this.orders.findModelsBySlugs([...wanted.keys()])
    const bySlug = new Map(models.map((m) => [m.slug, m]))
    const unavailable = new Set<string>(
      [...wanted.keys()].filter((slug) => !bySlug.has(slug))
    )
    // na ordem em que a cliente pediu (a consulta não tem ORDER BY)
    const lines: CartLine[] = [...wanted.keys()].flatMap((slug) => {
      const m = bySlug.get(slug)
      return m
        ? [{ productModelId: m.modelId, quantity: wanted.get(slug) as number }]
        : []
    })
    const quote = await this.pricing.quoteCart({
      lines,
      couponCode: dto.coupon?.trim() || null,
      customerId
    })
    const slugOf = new Map(models.map((m) => [m.modelId, m.slug]))
    const nameOf = new Map(models.map((m) => [m.modelId, m.name]))
    for (const id of quote.unavailable) {
      const slug = slugOf.get(id)
      if (slug) unavailable.add(slug)
    }
    return {
      lines: quote.lines.map((l) => ({
        slug: slugOf.get(l.productModelId) as string,
        name: nameOf.get(l.productModelId) as string,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        basePrice: l.basePrice,
        promoted: l.promotionId !== null,
        discount: (l.discountCents / 100).toFixed(2),
        lineTotal: l.lineTotal
      })),
      unavailable: [...wanted.keys()].filter((slug) => unavailable.has(slug)),
      applied: quote.applied,
      hints: quote.hints.map((h) => ({
        kind: h.kind,
        ...(h.code ? { code: h.code } : {}),
        ...(h.missingCents !== undefined
          ? { missingCents: h.missingCents }
          : {}),
        ...(h.missingItems !== undefined
          ? { missingItems: h.missingItems }
          : {}),
        message: cartHintMessage(h)
      })),
      subtotal: quote.subtotal,
      total: quote.total
    }
  }

  private async customerId(
    principal: CustomerPrincipal | undefined
  ): Promise<UUID | null> {
    if (!principal) return null
    const customer = await this.customers.findByCognitoSub(principal.sub)
    return customer && customer.status === CustomerStatus.ACTIVE
      ? customer.id
      : null
  }
}
