import { ConflictException, Inject, Injectable } from '@nestjs/common'
import type { CartHint } from '@/modules/cart-rule/domain/cart-rule.types'
import { cartHintMessage } from '@/modules/cart-rule/domain/services/cart-hint-message'
import { PublicOrderDto } from '@/modules/order/application/dtos/order.dto'
import { sumCartItems } from '@/modules/order/domain/services/sum-cart-items'
import {
  PRICING_SERVICE,
  type CartLine
} from '@/modules/pricing/domain/pricing.types'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import {
  buildWaUrl,
  normalizeWhatsapp
} from '@/modules/order/domain/services/order-whatsapp'
import {
  RESELLER_CATALOG_REPOSITORY,
  type ResellerCatalogRepository
} from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { SiteSettingsRepository } from '@/modules/site-settings/domain/repositories/site-settings.repository'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'

/** Janela em que o mesmo pedido (cliente + carrinho) devolve o pedido existente. */
export const ORDER_IDEMPOTENCY_WINDOW_MS = 10 * 60_000

/**
 * 409 `PROFILE_INCOMPLETE`: o código vai em `error` (o filtro global usa o nome
 * da exceção) e a mensagem é genérica, igual para cliente sem perfil e com
 * perfil pela metade.
 */
export class ProfileIncompleteException extends ConflictException {
  constructor() {
    super('Complete seu cadastro para continuar.')
    this.name = 'PROFILE_INCOMPLETE'
  }
}

/**
 * 409 `ITEMS_UNAVAILABLE`: algum item do carrinho não está à venda (fora do
 * catálogo ou sem preço). `unavailableSlugs` diz quais; o filtro global repassa.
 */
export class ItemsUnavailableException extends ConflictException {
  constructor(public readonly unavailableSlugs: string[]) {
    super({
      message: 'Alguns itens não estão mais disponíveis.',
      unavailableSlugs
    })
    this.name = 'ITEMS_UNAVAILABLE'
  }
}

/**
 * 409 `COUPON_NOT_APPLIED`: a cliente enviou um cupom que não vale para este
 * carrinho (desconhecido, vencido, esgotado, condição não atendida...). O
 * pedido NÃO é criado; `hint` (pt-BR) deixa o site avisar antes do WhatsApp.
 */
export class CouponNotAppliedException extends ConflictException {
  constructor(hint: CartHint) {
    const message = cartHintMessage(hint)
    super({
      message,
      hint: {
        kind: hint.kind,
        ...(hint.code ? { code: hint.code } : {}),
        ...(hint.missingCents !== undefined
          ? { missingCents: hint.missingCents }
          : {}),
        ...(hint.missingItems !== undefined
          ? { missingItems: hint.missingItems }
          : {}),
        message
      }
    })
    this.name = 'COUPON_NOT_APPLIED'
  }
}

/**
 * 409 `CATALOG_UNAVAILABLE`: o link por onde a cliente veio não vale mais
 * (desativado, trocado ou de revendedora inelegível). O pedido NÃO é criado nem
 * roteado para outra pessoa.
 */
export class CatalogUnavailableException extends ConflictException {
  constructor() {
    super('Este catálogo não está mais disponível. Fale com quem te enviou.')
    this.name = 'CATALOG_UNAVAILABLE'
  }
}

/** Trim + maiúsculas; vazio vira `null`. Os dois lados da comparação passam por aqui. */
const normalizeCoupon = (code: string | null | undefined): string | null =>
  code?.trim().toUpperCase() || null

export interface CreateOrderLineInput {
  slug: string
  quantity: number
}

@Injectable()
export class CreateOrderUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customers: CustomerRepository,
    @Inject('SiteSettingsRepository')
    private readonly siteSettings: SiteSettingsRepository,
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'quoteCart'>,
    @Inject(RESELLER_CATALOG_REPOSITORY)
    private readonly catalogs: Pick<
      ResellerCatalogRepository,
      'findActiveOwner' | 'findHeldModelIds'
    >
  ) {}

  async execute(
    principal: CustomerPrincipal,
    items: CreateOrderLineInput[],
    coupon?: string | null,
    catalogCode?: string | null
  ): Promise<PublicOrderDto> {
    const customer = await this.customers.findByCognitoSub(principal.sub)
    if (!customer || customer.status !== CustomerStatus.ACTIVE) {
      throw new ProfileIncompleteException()
    }

    const owner = catalogCode
      ? await this.catalogs.findActiveOwner(catalogCode)
      : null
    if (catalogCode && !owner) throw new CatalogUnavailableException()

    const wanted = sumCartItems(items)

    const models = await this.orders.findModelsBySlugs([...wanted.keys()])
    const bySlug = new Map(models.map((m) => [m.slug, m]))
    const unavailable = new Set<string>(
      [...wanted.keys()].filter((slug) => !bySlug.has(slug))
    )
    // pelo link só vale peça que está com a dona (a quantidade não é conferida)
    if (owner) {
      const held = await this.catalogs.findHeldModelIds(
        owner.resellerId,
        models.map((m) => m.modelId)
      )
      for (const m of models) {
        if (!held.has(m.modelId)) unavailable.add(m.slug)
      }
    }
    // o preço é sempre o do servidor; modelo fora do catálogo ou sem preço sai em `unavailable`
    // na ordem em que a cliente pediu: a consulta não tem ORDER BY e o texto do WhatsApp lista só os 5 primeiros
    const cartLines: CartLine[] = [...wanted.keys()].flatMap((slug) => {
      const m = bySlug.get(slug)
      return m
        ? [{ productModelId: m.modelId, quantity: wanted.get(slug) as number }]
        : []
    })
    const couponCode = normalizeCoupon(coupon)
    // o reenvio do mesmo carrinho reaproveita (ou expira) o pedido aberto da
    // cliente na janela e no mesmo canal: a reserva dele não conta contra a nova
    // cotação
    const quote = await this.pricing.quoteCart({
      lines: cartLines,
      couponCode,
      customerId: customer.id,
      exclude: {
        customerId: customer.id,
        since: new Date(Date.now() - ORDER_IDEMPOTENCY_WINDOW_MS),
        ...(owner ? { catalogResellerId: owner.resellerId } : {})
      }
    })
    const slugOf = new Map(models.map((m) => [m.modelId, m.slug]))
    for (const id of quote.unavailable) {
      const slug = slugOf.get(id)
      if (slug) unavailable.add(slug)
    }
    if (unavailable.size > 0) {
      // na ordem em que a cliente pediu
      throw new ItemsUnavailableException(
        [...wanted.keys()].filter((slug) => unavailable.has(slug))
      )
    }
    // cupom enviado que não se aplicou nunca é descartado em silêncio
    if (
      couponCode &&
      !quote.applied.some((a) => normalizeCoupon(a.code) === couponCode)
    ) {
      throw new CouponNotAppliedException(
        this.couponHint(quote.hints, couponCode)
      )
    }
    const nameOf = new Map(models.map((m) => [m.modelId, m.name]))

    // Lido a cada pedido: mudar raio/faixa/WhatsApp vale já no pedido seguinte.
    const settings = await this.siteSettings.get()
    const hasCoords =
      typeof customer.lat === 'number' && typeof customer.lng === 'number'

    const routed = await this.orders.routeAndCreate({
      customerId: customer.id,
      lines: quote.lines.map((l) => ({
        productModelId: l.productModelId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        basePrice: l.basePrice,
        promotionId: l.promotionId,
        promotionTargetId: l.promotionTargetId,
        discountCents: l.discountCents
      })),
      couponCode,
      appliedRules: quote.applied,
      ...(owner
        ? { catalogOwner: { id: owner.resellerId, phone: owner.phone } }
        : {}),
      customerCoords: hasCoords
        ? { lat: customer.lat as number, lng: customer.lng as number }
        : null,
      radiusKm: settings.radiusKm,
      tieBandKm: settings.tieBandKm,
      idempotencyWindowMs: ORDER_IDEMPOTENCY_WINDOW_MS
    })

    // Revendedora com telefone que não vira WhatsApp (ou pedido da administração):
    // o número é o da administração.
    const resellerNumber = routed.order.resellerId
      ? normalizeWhatsapp(routed.resellerPhone)
      : null
    const number = resellerNumber ?? settings.adminWhatsapp
    return {
      code: routed.order.code,
      waUrl: buildWaUrl(
        number,
        quote.lines.map((l) => ({
          name: nameOf.get(l.productModelId) as string,
          modelId: l.productModelId,
          quantity: l.quantity
        })),
        routed.order.code
      ),
      assignedTo: resellerNumber ? 'RESELLER' : 'ADMIN'
    }
  }

  /**
   * A dica do cupom que não valeu, da mais específica para a mais genérica: a de
   * situação do cupom (COUPON_*, exceto NOT_ELIGIBLE), a de condição da regra do
   * cupom (falta valor/peças) e por fim COUPON_NOT_ELIGIBLE ("não se aplica aos
   * itens do carrinho"), que também é o aviso quando nenhuma dica veio.
   */
  private couponHint(hints: CartHint[], couponCode: string): CartHint {
    const status = hints.find(
      (h) => h.kind.startsWith('COUPON_') && h.kind !== 'COUPON_NOT_ELIGIBLE'
    )
    if (status) return { ...status, code: status.code ?? couponCode }
    return (
      hints.find(
        (h) =>
          h.kind !== 'COUPON_NOT_ELIGIBLE' &&
          normalizeCoupon(h.code) === couponCode
      ) ?? {
        ruleId: null,
        code: couponCode,
        kind: 'COUPON_NOT_ELIGIBLE'
      }
    )
  }
}
