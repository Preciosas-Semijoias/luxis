import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import {
  ConfirmOrderDto,
  ConfirmOrderResponseDto
} from '@/modules/order/application/dtos/order.dto'
import {
  CART_RULE_REPOSITORY,
  CartRuleRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import {
  allocateDiscount,
  splitAcrossUnits
} from '@/modules/cart-rule/domain/services/allocate-discount'
import { effectivePerCustomerUses } from '@/modules/cart-rule/domain/services/cart-rule-limits'
import { toCents } from '@/modules/cart-rule/domain/services/money'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { evaluateOrderRules } from '@/modules/order/domain/services/order-cart-rules'
import { UpdateOrderStatusUseCase } from '@/modules/order/application/use-cases/update-order-status.use-case'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import {
  PROMOTION_REPOSITORY,
  PromotionRepository
} from '@/modules/promotion/domain/repositories/promotion.repository'
import { CreateSaleDto } from '@/modules/sale/application/dtos/create-sale.dto'
import { CreateSaleUseCase } from '@/modules/sale/application/use-cases/create/create-sale.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const MIN_KEEP_REASON = 5

/** Resultado das regras na confirmação: parcelas por peça e totais independentes. */
interface RuleAllocation {
  /** Desconto por peça de cada item (índice = ordem das peças escolhidas). */
  shares: Map<string, number[]>
  /** Desconto confirmado de cada linha de `order_applied_rules` (centavos, por id da linha). */
  ruleDiscounts: Map<string, number>
  /** Desconto total que fica, vindo do motor (ou do gravado, em KEEP_ORDER). */
  discountCents: number
}

@Injectable()
export class ConfirmOrderUseCase {
  private readonly logger = new Logger(ConfirmOrderUseCase.name)

  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: PricingService,
    private readonly createSale: CreateSaleUseCase,
    private readonly updateStatus: UpdateOrderStatusUseCase,
    @Inject(PROMOTION_REPOSITORY)
    private readonly promotions: PromotionRepository,
    @Inject(CART_RULE_REPOSITORY)
    private readonly cartRules: CartRuleRepository
  ) {}

  /**
   * Confirma o pedido e cria a venda (revendedora: peças do inventário dela;
   * administração: estoque central, venda PENDING). Tudo que dá para validar é
   * validado ANTES de mexer no pedido. Depois, a ordem é: (NEW → CONTACTED pelo
   * caminho que põe a cliente na carteira) → compare-and-swap para CONFIRMED →
   * venda. Duas confirmações simultâneas: só uma passa do swap, a outra recebe
   * 409. Se a venda falhar, o status e as retiradas voltam ao que eram e o erro
   * sobe (a cliente que já entrou na carteira em NEW → CONTACTED fica, e o
   * pedido volta para CONTACTED).
   *
   * Promoção: depois do swap (só o vencedor chega aqui), por item com
   * `promotionTargetId` e limite, consome `quantidade − retiradas` (UPDATE
   * atômico: confirmações de pedidos diferentes disputando a última unidade,
   * só uma consome). Consumiu → preço do item, nunca acima do base atual (vale
   * mesmo vencida por tempo); não coube → preço base atual. Na administração
   * mantendo o preço, tenta consumir e segue sem falhar. Qualquer falha depois
   * do swap (preço indisponível, venda) reverte a confirmação e devolve as
   * mesmas unidades; falha ao devolver é logada, o erro original sobe. O
   * consumo é um UPDATE próprio, fora da transação da venda: queda do processo
   * entre consumir e devolver deixa unidades consumidas sem venda (limite
   * aceito, sem reconciliação).
   *
   * Regras de carrinho: depois do consumo das promoções (o preço por peça já
   * está decidido), recalcula as regras GRAVADAS no pedido sobre as peças que
   * saem (quantidade − retiradas); janela de tempo não exclui regra do pedido,
   * mas condição que deixou de fechar, limite esgotado ou limite por cliente
   * sim (saem do recálculo; a prévia mostra o motivo). Exclusividade e primeira
   * compra valem como no pedido (não se reavaliam). TODA regra aplicada consome
   * numa transação com o resgate, com ou sem limite (trava da regra serializa a
   * disputa pelo último uso; o resgate de regra sem limite é informativo;
   * primeira compra só se consome uma vez por cliente). O desconto de cada regra vira desconto por peça
   * (proporcional por linha, resto na maior; por unidade, resto nas
   * primeiras) e a soma dos `applied_price` tem de bater com o total
   * recalculado, senão nada é vendido. `KEEP_ORDER` mantém o desconto gravado,
   * tenta consumir e segue mesmo se o consumo for recusado. Qualquer falha depois do swap
   * devolve também o uso das regras.
   */
  async execute(
    user: UserPayload,
    id: string,
    dto: ConfirmOrderDto
  ): Promise<ConfirmOrderResponseDto> {
    const order = await this.orders.findById(id)
    if (
      !order ||
      (user.role === Role.RESELLER && order.resellerId !== user.id)
    ) {
      throw new NotFoundException('Order not found')
    }
    if (
      order.status !== OrderStatus.NEW &&
      order.status !== OrderStatus.CONTACTED
    ) {
      throw new ConflictException(
        `O pedido está ${order.status} e não pode ser confirmado`
      )
    }

    // preço: KEEP_ORDER só da administração, com motivo; migrado sempre usa o atual
    const keep = dto.priceMode === 'KEEP_ORDER'
    if (keep && user.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Só a administração pode manter o preço do pedido'
      )
    }
    const reason = dto.keepPriceReason?.trim() ?? ''
    if (keep && reason.length < MIN_KEEP_REASON) {
      throw new BadRequestException(
        `Informe o motivo de manter o preço do pedido (mínimo ${MIN_KEEP_REASON} caracteres)`
      )
    }
    const useOrderPrice = keep && !order.migrated

    // retiradas: itens deste pedido, de 0 a quantidade
    const itemById = new Map<string, (typeof order.items)[number]>(
      order.items.map((i) => [i.id, i])
    )
    const retiredByItem = new Map<string, number>()
    for (const r of dto.retired ?? []) {
      const item = itemById.get(r.itemId)
      if (!item) {
        throw new BadRequestException('Item retirado não pertence ao pedido')
      }
      if (
        !Number.isInteger(r.quantity) ||
        r.quantity < 0 ||
        r.quantity > item.quantity
      ) {
        throw new BadRequestException(
          'Quantidade retirada deve ir de 0 até a quantidade do item'
        )
      }
      if (retiredByItem.has(r.itemId)) {
        throw new BadRequestException('Item retirado repetido')
      }
      retiredByItem.set(r.itemId, r.quantity)
    }

    // peças: contagem por item e modelo certo
    const piecesByItem = new Map<string, string[]>()
    for (const p of dto.pieces) {
      if (!itemById.has(p.itemId)) {
        throw new BadRequestException(
          'Peças informadas para item de outro pedido'
        )
      }
      if (piecesByItem.has(p.itemId)) {
        throw new BadRequestException('Item repetido na lista de peças')
      }
      piecesByItem.set(p.itemId, p.productIds)
    }
    const allPieces = [...piecesByItem.values()].flat()
    if (new Set(allPieces).size !== allPieces.length) {
      throw new BadRequestException('Há peças repetidas na confirmação')
    }
    if (allPieces.length === 0) {
      throw new BadRequestException(
        'Nenhuma peça na confirmação: se nada será vendido, marque o pedido como Perdido'
      )
    }
    const modelOf = await this.orders.findProductModelIds(allPieces)
    for (const item of order.items) {
      const chosen = piecesByItem.get(item.id) ?? []
      const expected = item.quantity - (retiredByItem.get(item.id) ?? 0)
      if (chosen.length !== expected) {
        throw new BadRequestException(
          `O item precisa de exatamente ${expected} peça(s), vieram ${chosen.length}`
        )
      }
      for (const productId of chosen) {
        const model = modelOf.get(productId)
        if (!model) {
          throw new BadRequestException(
            'Uma das peças informadas não foi encontrada.'
          )
        }
        if (model !== item.productModelId) {
          throw new BadRequestException(
            'A peça escolhida não é do modelo do item'
          )
        }
      }
    }

    // preço aplicado por peça + consumo do limite das promoções
    const promoTargetIds = [
      ...new Set(
        order.items.flatMap((i) =>
          i.promotionTargetId ? [i.promotionTargetId] : []
        )
      )
    ]
    const usage = new Map(
      (promoTargetIds.length > 0
        ? await this.promotions.findTargetUsage(promoTargetIds)
        : []
      ).map((u) => [u.targetId, u])
    )
    // NEW → CONTACTED (entra na carteira), depois o swap para CONFIRMED. O swap
    // vem ANTES do consumo: só quem o vence consome e decide o preço, então duas
    // confirmações do mesmo pedido nunca disputam as mesmas unidades.
    let from = order.status
    if (from === OrderStatus.NEW) {
      await this.updateStatus.execute(user, id, OrderStatus.CONTACTED)
      from = OrderStatus.CONTACTED
    }
    const retired = order.items
      .filter((i) => retiredByItem.has(i.id))
      .map((i) => ({ itemId: i.id, quantity: retiredByItem.get(i.id) ?? 0 }))
    const confirmed = await this.orders.confirm(
      id,
      from,
      new Date(),
      useOrderPrice ? reason : null,
      retired
    )
    if (!confirmed) throw new ConflictException('O pedido mudou de status')

    // unidades de fato consumidas: é o que `release` devolve em qualquer falha
    const consumed: { targetId: UUID; units: number }[] = []
    // regras de carrinho com resgate gravado nesta confirmação
    const consumedRules = new Set<UUID>()
    try {
      const priceByItem = new Map<string, string>()
      const promotedByItem = new Map<string, boolean>()
      const current = useOrderPrice
        ? new Map<UUID, string>()
        : await this.pricing.currentPrices([
            ...new Set(order.items.map((i) => i.productModelId as UUID))
          ])
      for (const item of order.items) {
        // só saem na venda quantidade − retiradas; retirada nunca consome
        const units = item.quantity - (retiredByItem.get(item.id) ?? 0)
        const targetId = item.promotionTargetId
        let exhausted = false
        if (targetId && units > 0 && usage.get(targetId)?.unitLimit != null) {
          if (await this.promotions.consume(undefined, targetId, units)) {
            consumed.push({ targetId, units })
          } else {
            exhausted = true
          }
        }
        // promoção que cabe (ou vencida por tempo, ou sem limite) mantém o
        // preço do pedido, nunca acima do preço base atual; esgotada cai para o
        // preço base atual. Na administração mantendo o preço, esgotar não
        // impede nada: a venda pode passar do limite e essa venda não é
        // contada (consume falhou).
        const keepsItemPrice = useOrderPrice || (!!targetId && !exhausted)
        const currentPrice = current.get(item.productModelId as UUID)
        let price: string | undefined
        if (useOrderPrice) {
          price = item.unitPrice
        } else if (keepsItemPrice) {
          price =
            currentPrice !== undefined &&
            Number(currentPrice) < Number(item.unitPrice)
              ? currentPrice
              : item.unitPrice
        } else {
          price = currentPrice
        }
        // preço atual zero conta como indisponível, como no checkout
        if (price === undefined || (!useOrderPrice && !(Number(price) > 0))) {
          throw new ConflictException(
            'Preço atual do modelo indisponível para este item'
          )
        }
        priceByItem.set(item.id, price)
        promotedByItem.set(item.id, item.promotionId !== null && keepsItemPrice)
      }

      // descontos das regras de carrinho, já rateados por peça de cada item
      const allocation = await this.allocateRules({
        order,
        retiredByItem,
        priceByItem,
        promotedByItem,
        keep: useOrderPrice,
        consumedRules
      })

      const unitShares = allocation.shares
      const appliedPrices = new Map<UUID, string>()
      // soma das peças como serão vendidas (preço × unidades − parcelas)
      let soldCents = 0
      // referência independente: preço × unidades vendidas, sem passar pelo rateio
      let grossCents = 0
      const confirmedItems: { itemId: string; discount: string }[] = []
      for (const item of order.items) {
        const units = item.quantity - (retiredByItem.get(item.id) ?? 0)
        const price = priceByItem.get(item.id) as string
        const unitCents = toCents(price)
        const shares = unitShares.get(item.id) ?? []
        grossCents += unitCents * units
        confirmedItems.push({
          itemId: item.id,
          discount: (shares.reduce((x, c) => x + c, 0) / 100).toFixed(2)
        })
        ;(piecesByItem.get(item.id) ?? []).forEach((productId, k) => {
          const share = shares[k] ?? 0
          if (share > unitCents) {
            throw new Error(
              `Desconto por peça acima do preço (item ${item.id}, peça ${k})`
            )
          }
          soldCents += unitCents - share
          appliedPrices.set(
            productId as UUID,
            share === 0 ? price : ((unitCents - share) / 100).toFixed(2)
          )
        })
      }
      // conferência final: a soma das peças vendidas bate com o total vindo do
      // motor (ou do desconto gravado, na manutenção do preço), por um caminho
      // que não passa pelo rateio; senão nada é vendido
      const expectedCents = grossCents - allocation.discountCents
      if (soldCents !== expectedCents) {
        throw new Error(
          `Rateio inconsistente no pedido ${id}: peças somam ${soldCents} centavos, total recalculado ${expectedCents}`
        )
      }
      // desfecho confirmado gravado ANTES da venda (o detalhe e as listas
      // passam a mostrar o desconto da venda); a compensação zera de novo
      await this.orders.saveConfirmedOutcome(
        id,
        confirmedItems,
        order.appliedRules.flatMap((r) =>
          r.id
            ? [
                {
                  id: r.id,
                  discount: (
                    (allocation.ruleDiscounts.get(r.id) ?? 0) / 100
                  ).toFixed(2)
                }
              ]
            : []
        )
      )

      const saleDto = Object.assign(new CreateSaleDto(), {
        productIds: allPieces as UUID[],
        saleDate: dto.saleDate,
        paymentMethod: dto.paymentMethod,
        numberInstallments: dto.numberInstallments,
        installmentsInterval: dto.installmentsInterval,
        customerId: order.customerId
      })
      const sale = await this.createSale.execute(saleDto, user, {
        orderId: order.id,
        appliedPrices
      })
      return { saleId: sale.id }
    } catch (error) {
      try {
        await this.orders.revertConfirmation(
          id,
          from,
          order.items.map((i) => ({
            itemId: i.id,
            quantity: i.retiredQuantity
          }))
        )
      } catch (revertError) {
        // pedido fica CONFIRMED sem venda: logar os dois erros e subir o original
        this.logger.error(
          `Falha ao reverter a confirmação do pedido ${id} (erro original: ${error instanceof Error ? error.message : String(error)})`,
          revertError instanceof Error ? revertError.stack : String(revertError)
        )
      }
      await this.releaseUnits(id, consumed, error)
      await this.releaseRules(id, consumedRules, error)
      throw error
    }
  }

  /**
   * Regras de carrinho do pedido: devolve, por item, o desconto por peça
   * (índice = ordem das peças escolhidas). Sem regras, mapa vazio. Consome o
   * uso das regras (cada consumo numa transação com o resgate); o
   * que o limite recusa sai do recálculo. `consumedRules` recebe o que ficou
   * com resgate gravado, para a compensação.
   */
  private async allocateRules(input: {
    order: Order
    retiredByItem: Map<string, number>
    priceByItem: Map<string, string>
    promotedByItem: Map<string, boolean>
    keep: boolean
    consumedRules: Set<UUID>
  }): Promise<RuleAllocation> {
    const { order, retiredByItem, consumedRules } = input
    const shares = new Map<string, number[]>()
    const ruleDiscounts = new Map<string, number>()
    if (order.appliedRules.length === 0) {
      return { shares, ruleDiscounts, discountCents: 0 }
    }
    const unitsOf = (i: Order['items'][number]): number =>
      i.quantity - (retiredByItem.get(i.id) ?? 0)
    const rules = await this.cartRules.findByIds(
      order.appliedRules.flatMap((r) => (r.ruleId ? [r.ruleId] : [])),
      order.customerId
    )

    if (input.keep) {
      // administração mantendo o preço: vale o desconto gravado, o limite não
      // é exigido (tenta consumir e segue). O desconto de cada item é rateado
      // pela quantidade original; saem as parcelas das peças que ficam.
      const byId = new Map(rules.map((r) => [r.id, r]))
      for (const stored of order.appliedRules) {
        const rule = stored.ruleId ? byId.get(stored.ruleId) : undefined
        if (!rule) continue
        if (
          await this.cartRules.consumeAtomic(
            rule.id,
            order.customerId,
            order.id,
            stored.discount
          )
        ) {
          consumedRules.add(rule.id)
        }
      }
      // desconto do pedido que fica = gravado − parcelas das peças retiradas
      // (conta pelas parcelas que saem, não pelas que ficam)
      let storedCents = 0
      let retiredShareCents = 0
      for (const item of order.items) {
        const cents = toCents(item.discount)
        storedCents += cents
        if (cents > 0) {
          const split = splitAcrossUnits(cents, item.quantity)
          shares.set(item.id, split.slice(0, unitsOf(item)))
          retiredShareCents += split
            .slice(unitsOf(item))
            .reduce((x, c) => x + c, 0)
        }
      }
      const keptCents = storedCents - retiredShareCents
      // desconto que fica de cada regra: rateio exato do mantido pelos totais
      // gravados, para a soma das regras bater com a dos itens
      const withId = order.appliedRules.filter((r) => r.id)
      const perRule = allocateDiscount(
        withId.map((r) => toCents(r.discount)),
        keptCents
      )
      withId.forEach((r, k) => ruleDiscounts.set(r.id as string, perRule[k]))
      return { shares, ruleDiscounts, discountCents: keptCents }
    }

    const categories = await this.orders.findModelCategories([
      ...new Set(order.items.map((i) => i.productModelId))
    ])
    const outcome = await evaluateOrderRules({
      lines: order.items
        .filter((i) => unitsOf(i) > 0)
        .map((i) => ({
          itemId: i.id,
          productModelId: i.productModelId,
          categoryId: categories.get(i.productModelId) as UUID,
          units: unitsOf(i),
          unitCents: toCents(input.priceByItem.get(i.id) as string),
          promoted: input.promotedByItem.get(i.id) ?? false
        })),
      stored: order.appliedRules,
      rules,
      customerId: order.customerId,
      gate: async (rule, discountCents) => {
        const ok = await this.cartRules.consumeAtomic(
          rule.id,
          order.customerId,
          order.id,
          (discountCents / 100).toFixed(2)
        )
        if (ok) {
          consumedRules.add(rule.id)
          return null
        }
        // sem limite total, a recusa só pode ser o limite por cliente (os
        // contadores lidos antes podem estar velhos se outro pedido consumiu
        // no meio); com limite total vale a conferência dos contadores lidos
        const perCustomer = effectivePerCustomerUses(rule)
        return rule.maxUses === null ||
          (perCustomer !== null && rule.customerRedemptions >= perCustomer)
          ? 'CUSTOMER_LIMIT'
          : 'LIMIT_EXHAUSTED'
      }
    })
    // uma recusa depois do consumo de outra regra pode fazer o motor trocar o
    // conjunto (ex.: regra não somável passa a ganhar): o que foi consumido e
    // saiu do resultado volta. As regras são consumidas em ordem de prioridade
    // e as anteriores não dependem das posteriores, então o desconto de quem
    // fica não muda.
    const finalIds = new Set(outcome.applied.map((a) => a.rule.id))
    for (const ruleId of [...consumedRules]) {
      if (!finalIds.has(ruleId)) {
        await this.cartRules.releaseAtomic(ruleId, order.id)
        consumedRules.delete(ruleId)
      }
    }
    for (const item of order.items) {
      const cents = outcome.discountByItem.get(item.id) ?? 0
      if (cents > 0) shares.set(item.id, splitAcrossUnits(cents, unitsOf(item)))
    }
    for (const stored of order.appliedRules) {
      if (!stored.id) continue
      const hit = outcome.applied.find((a) => a.rule.id === stored.ruleId)
      ruleDiscounts.set(stored.id, hit?.discountCents ?? 0)
    }
    return {
      shares,
      ruleDiscounts,
      discountCents: outcome.totalDiscountCents
    }
  }

  /** Devolve o uso das regras consumidas; falha é logada e engolida. */
  private async releaseRules(
    orderId: string,
    consumedRules: Set<UUID>,
    original: unknown
  ): Promise<void> {
    for (const ruleId of consumedRules) {
      try {
        await this.cartRules.releaseAtomic(ruleId, orderId as UUID)
      } catch (releaseError) {
        this.logger.error(
          `Falha ao devolver o uso da regra ${ruleId} do pedido ${orderId} (erro original: ${original instanceof Error ? original.message : String(original)})`,
          releaseError instanceof Error
            ? releaseError.stack
            : String(releaseError)
        )
      }
    }
  }

  /**
   * Devolve as unidades consumidas (mesmas quantidades). Uma falha aqui é
   * logada e engolida: o erro original é o que precisa subir.
   */
  private async releaseUnits(
    orderId: string,
    consumed: { targetId: UUID; units: number }[],
    original: unknown
  ): Promise<void> {
    for (const c of consumed) {
      try {
        await this.promotions.release(undefined, c.targetId, c.units)
      } catch (releaseError) {
        this.logger.error(
          `Falha ao devolver ${c.units} unidade(s) do alvo ${c.targetId} do pedido ${orderId} (erro original: ${original instanceof Error ? original.message : String(original)})`,
          releaseError instanceof Error
            ? releaseError.stack
            : String(releaseError)
        )
      }
    }
  }
}
