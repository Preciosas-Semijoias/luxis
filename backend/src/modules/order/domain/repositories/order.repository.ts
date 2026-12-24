import { UUID } from 'crypto'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { OrderSort } from '@/modules/order/domain/services/order-search'

export interface RouteOrderCommand {
  customerId: UUID
  /**
   * Itens já cotados pelo servidor (preço do servidor). O mesmo modelo pode vir
   * em duas linhas: a promocional e a de preço normal. Sem `basePrice` (legado),
   * grava `base_price = unitPrice`; sem promoção, os dois ids ficam nulos.
   */
  lines: {
    productModelId: UUID
    quantity: number
    unitPrice: string
    basePrice?: string
    promotionId?: UUID | null
    promotionTargetId?: UUID | null
    /** Desconto da linha em centavos (todas as regras somadas); ausente = 0. */
    discountCents?: number
  }[]
  /** Cupom enviado (normalizado); entra na chave de idempotência. */
  couponCode?: string | null
  /** Regras aplicadas na cotação: gravadas em `order_applied_rules` e na chave. */
  appliedRules?: {
    ruleId: UUID
    code: string | null
    name: string
    /** Desconto total da regra, com 2 casas. */
    discount: string
  }[]
  /**
   * Dona do link por onde o pedido veio: ele é dela, sem roteamento. Cada link
   * é um canal próprio, separado do catálogo geral (ausente ou null).
   */
  catalogOwner?: { id: UUID; phone: string } | null
  /** Coordenadas (grosseiras) da cliente; null = sem CEP, vai para a administração. */
  customerCoords: { lat: number; lng: number } | null
  radiusKm: number
  tieBandKm: number
  /** Janela de idempotência e de substituição por cliente + carrinho. */
  idempotencyWindowMs: number
}

export interface RoutedOrder {
  order: Order
  /** true = já existia um pedido recente da mesma cliente com o mesmo carrinho. */
  reused: boolean
  /** Telefone cadastrado da revendedora do pedido (null para a administração). */
  resellerPhone: string | null
}

/** Resumo dos itens que as listas mostram (revendedora e administração). */
export interface OrderItemsSummary {
  /** Nomes dos itens, separados por vírgula. */
  productName: string
  /** Itens distintos do pedido. */
  itemCount: number
  /** "2x Brinco, 1x Anel". */
  itemsSummary: string
  /** Soma de quantidade × preço unitário menos os descontos, com 2 casas. */
  total: string
}

/** Pedido com itens, cliente e nome dos modelos, para a tela de detalhe. */
export interface OrderDetailRecord {
  order: Order
  customerId: UUID
  customerName: string
  customerPhone: string | null
  /** Nome do modelo por `productModelId`. */
  itemNames: Record<string, string>
  /** Nome da promoção por `promotionId` (só as que algum item referencia). */
  promotionNames: Record<string, string>
}

export interface NearbyHolderQuery {
  /** As coordenadas da cliente (lidas pelo repositório) são o centro do raio. */
  customerId: UUID
  /** Revendedora dona do pedido, que não entra (null = pedido da administração). */
  excludeResellerId: UUID | null
  modelIds: UUID[]
  radiusKm: number
}

/** Quem tem o modelo perto: só nome e peças (nada que identifique ou localize). */
export interface NearbyHolderRow {
  modelId: UUID
  resellerName: string
  units: number
}

/** Linha da lista da revendedora: a cliente aparece SÓ porque o pedido é dela. */
export interface ResellerOrderRow extends OrderItemsSummary {
  id: string
  code: string
  status: OrderStatus
  createdAt: Date
  customerName: string
  customerPhone: string | null
}

export interface AdminOrderRow extends OrderItemsSummary {
  id: string
  code: string
  status: OrderStatus
  assignedTo: 'RESELLER' | 'ADMIN'
  assignedBy: OrderAssignedBy
  distanceKm: number | null
  resellerId: string | null
  resellerName: string | null
  createdAt: Date
  contactedAt: Date | null
  waOpenedAt: Date | null
  customerId: string
  customerName: string
  customerEmail: string | null
  customerCpfMask: string | null
}

export interface AdminOrderFilter {
  status?: OrderStatus
  resellerId?: UUID
  start?: Date
  end?: Date
  /** Código do pedido, nome da peça ou nome da cliente (ILIKE parametrizado). */
  search?: string
  sort?: OrderSort
  page: number
  limit: number
}

export abstract class OrderRepository {
  /**
   * Idempotência + roteamento + criação numa única transação (ver ADR-3):
   * devolve o pedido recente da mesma cliente/carrinho, ou escolhe a revendedora
   * por cobertura do carrinho, trava a linha dela, grava o pedido com os itens,
   * move `last_order_at` e expira os NEW sem wa_opened_at de outro carrinho da
   * mesma cliente e do mesmo canal na janela. Com `catalogOwner`, o pedido vai
   * para a dona, sem candidatas e sem mover `last_order_at`.
   */
  abstract routeAndCreate(command: RouteOrderCommand): Promise<RoutedOrder>
  /** Modelos pelos slugs (slug sem modelo simplesmente não volta). */
  abstract findModelsBySlugs(
    slugs: string[]
  ): Promise<{ slug: string; modelId: UUID; name: string }[]>
  abstract findById(id: string): Promise<Order | null>
  /** Pedido com itens (ordenados por nome), cliente e nomes; null se não existe. */
  abstract findDetail(id: string): Promise<OrderDetailRecord | null>
  /**
   * Muda só `availability` do item, e só se ele pertence ao pedido; false se
   * não existe (a quantidade retirada nunca é tocada).
   */
  abstract setItemAvailability(
    orderId: string,
    itemId: string,
    availability: OrderItemAvailability
  ): Promise<boolean>
  /**
   * Outras revendedoras ativas, com opt-in, dentro do raio a partir da cliente,
   * com peças ASSIGNED dos modelos pedidos. Mesmo filtro geográfico da atribuição.
   */
  abstract nearbyHolders(query: NearbyHolderQuery): Promise<NearbyHolderRow[]>
  /** Muda o status só se ainda estiver em `from`; null se perdeu a corrida. */
  abstract transition(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    now: Date
  ): Promise<Order | null>
  /** Modelo de cada peça física (id da peça → id do modelo); id inexistente fica de fora. */
  abstract findProductModelIds(ids: string[]): Promise<Map<string, string>>
  /** Categoria de cada modelo (id do modelo → id da categoria), para o escopo das regras. */
  abstract findModelCategories(modelIds: string[]): Promise<Map<string, string>>
  /**
   * Confirmação atômica (compare-and-swap): `from` → CONFIRMED com `confirmed_at`
   * e o motivo de preço mantido, e grava as quantidades retiradas dos itens.
   * false se o status já não era `from` (nada é gravado).
   */
  abstract confirm(
    id: string,
    from: OrderStatus,
    now: Date,
    priceKeptReason: string | null,
    retired: { itemId: string; quantity: number }[]
  ): Promise<boolean>
  /**
   * Desfaz `confirm` quando a venda falhou: CONFIRMED → `previous`, limpa
   * `confirmed_at` e o motivo, restaura as quantidades retiradas.
   */
  abstract revertConfirmation(
    id: string,
    previous: OrderStatus,
    retiredBefore: { itemId: string; quantity: number }[]
  ): Promise<boolean>
  /**
   * Grava o desfecho confirmado (`confirmed_discount` por item e por regra
   * aplicada), antes da venda. `revertConfirmation` zera de novo.
   */
  abstract saveConfirmedOutcome(
    id: string,
    items: { itemId: string; discount: string }[],
    rules: { id: string; discount: string }[]
  ): Promise<void>
  /** Marca `wa_opened_at` uma vez; false se o pedido não é da cliente. */
  abstract markWaOpened(
    code: string,
    customerId: UUID,
    now: Date
  ): Promise<boolean>
  abstract pageForReseller(
    resellerId: UUID,
    page: number,
    limit: number,
    status?: OrderStatus
  ): Promise<{ items: ResellerOrderRow[]; total: number }>
  abstract pageForAdmin(
    filter: AdminOrderFilter
  ): Promise<{ items: AdminOrderRow[]; total: number }>
  /** NEW criados antes de `before` viram EXPIRED; devolve quantos. */
  abstract expireStale(before: Date, now: Date): Promise<number>
  /** Apaga pedidos criados antes de `before`; devolve quantos. */
  abstract deleteOlderThan(before: Date): Promise<number>
}

export const ORDER_REPOSITORY = 'OrderRepository'
