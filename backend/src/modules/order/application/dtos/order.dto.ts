import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import {
  ORDER_SEARCH_MAX_LENGTH,
  ORDER_SORTS,
  OrderSort
} from '@/modules/order/domain/services/order-search'
import { CATALOG_CODE_PATTERN } from '@/modules/reseller-catalog/domain/catalog-code'

/** Limites do carrinho: itens distintos e quantidade por item. */
export const MAX_ORDER_ITEMS = 20
export const MAX_ORDER_ITEM_QUANTITY = 20

/** Tamanho máximo do código do cupom. */
export const COUPON_MAX_LENGTH = 40

/** Padrão do slug do catálogo (minúsculas, dígitos e hífens). */
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Status que o PATCH aceita (EXPIRED só nasce na rotina; NEW é o ponto de partida). */
export const SETTABLE_ORDER_STATUSES = [
  OrderStatus.CONTACTED,
  OrderStatus.LOST
] as const

/** Preço da venda gerada pela confirmação: o atual do modelo ou o do pedido. */
export const ORDER_PRICE_MODES = ['CURRENT', 'KEEP_ORDER'] as const
export type OrderPriceMode = (typeof ORDER_PRICE_MODES)[number]

export class CreateOrderItemDto {
  @ApiProperty({
    description: 'Slug da peça no catálogo público',
    example: 'brinco-ouro-perola',
    maxLength: 80
  })
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_PATTERN, { message: 'slug inválido' })
  slug: string

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 20, example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ORDER_ITEM_QUANTITY)
  quantity: number
}

export class CreateOrderDto {
  @ApiProperty({
    type: () => [CreateOrderItemDto],
    minItems: 1,
    maxItems: MAX_ORDER_ITEMS,
    description:
      'Carrinho: o preço nunca vem do cliente, o servidor cota cada item.'
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ORDER_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[]

  @ApiPropertyOptional({
    maxLength: COUPON_MAX_LENGTH,
    example: 'XPTO',
    description:
      'Cupom (sem diferenciar maiúsculas). Cupom que não vale para o carrinho dá 409 COUPON_NOT_APPLIED com a dica; sem cupom, as regras automáticas continuam valendo.'
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUPON_MAX_LENGTH)
  coupon?: string

  @ApiPropertyOptional({
    pattern: CATALOG_CODE_PATTERN.source,
    description:
      'Código do link `/r/<código>` por onde a cliente veio: o pedido vai para a dona do link, sem roteamento. Link que não vale mais dá 409 CATALOG_UNAVAILABLE.'
  })
  @IsOptional()
  @IsString()
  @Matches(CATALOG_CODE_PATTERN, { message: 'catalogCode inválido' })
  catalogCode?: string
}

/** Resposta pública do pedido: NADA além disto (o número só vai dentro do waUrl). */
export class PublicOrderDto {
  @ApiProperty({
    description: 'Código curto do pedido (consta na mensagem do WhatsApp)',
    example: 'K7M2QX'
  })
  code: string

  @ApiProperty({
    description: 'Link do WhatsApp (wa.me) com a mensagem pronta',
    example: 'https://wa.me/5511987654321?text=Ol%C3%A1...'
  })
  waUrl: string

  @ApiProperty({
    description: 'Quem atenderá: uma revendedora ou a administração',
    enum: ['RESELLER', 'ADMIN']
  })
  assignedTo: 'RESELLER' | 'ADMIN'
}

export class OrderPageQueryDto {
  @ApiPropertyOptional({ type: 'number', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number

  @ApiPropertyOptional({
    type: 'number',
    default: 20,
    minimum: 1,
    maximum: 100
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number
}

/** Página da revendedora: filtro opcional por status (aplicado no banco). */
export class ResellerOrderPageQueryDto extends OrderPageQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus
}

export class AdminOrderPageQueryDto extends OrderPageQueryDto {
  @ApiPropertyOptional({
    description:
      'Texto: código do order, nome da peça ou nome da cliente (contém, sem diferenciar maiúsculas)',
    maxLength: ORDER_SEARCH_MAX_LENGTH
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(ORDER_SEARCH_MAX_LENGTH)
  search?: string

  @ApiPropertyOptional({
    enum: ORDER_SORTS,
    default: 'createdAt',
    description:
      'createdAt = mais novos primeiro; status = NEW antes dos demais'
  })
  @IsOptional()
  @IsIn(ORDER_SORTS)
  sort?: OrderSort

  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus

  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  resellerId?: string

  @ApiPropertyOptional({ type: 'string', format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  start?: Date

  @ApiPropertyOptional({ type: 'string', format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  end?: Date
}

export class UpdateOrderStatusDto {
  @ApiProperty({
    enum: SETTABLE_ORDER_STATUSES,
    description:
      'Novo status: CONTACTED ou LOST (a confirmação tem rota própria: POST /orders/:id/confirm)'
  })
  @IsIn(SETTABLE_ORDER_STATUSES)
  status: OrderStatus
}

export class OrderStatusResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus
}

/** Contato da cliente: aparece SÓ para a revendedora dona do pedido. */
export class OrderCustomerContactDto {
  @ApiProperty({ example: 'Maria Souza' })
  name: string

  @ApiProperty({ type: String, nullable: true, example: '11987654321' })
  phone: string | null
}

export class ResellerOrderDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ example: 'K7M2QX' })
  code: string

  @ApiProperty({
    example: 'Brinco Ouro Pérola',
    description: 'Nomes dos itens, separados por vírgula'
  })
  productName: string

  @ApiProperty({
    type: 'integer',
    example: 2,
    description: 'Itens distintos do pedido'
  })
  itemCount: number

  @ApiProperty({ example: '2x Brinco, 1x Anel' })
  itemsSummary: string

  @ApiProperty({
    example: '45.50',
    description: 'Soma de quantidade × preço unitário, com 2 casas'
  })
  total: string

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date

  @ApiProperty({ type: OrderCustomerContactDto })
  customer: OrderCustomerContactDto
}

export class ResellerOrderPageDto {
  @ApiProperty({ type: [ResellerOrderDto] })
  items: ResellerOrderDto[]

  @ApiProperty({ type: 'number' })
  total: number

  @ApiProperty({ type: 'number' })
  page: number

  @ApiProperty({ type: 'number' })
  limit: number
}

/** Cliente na visão da administração: CPF só mascarado, nunca cifra/hash. */
export class AdminOrderCustomerDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ example: 'Maria Souza' })
  name: string

  @ApiProperty({ type: String, nullable: true })
  email: string | null

  @ApiProperty({ type: String, nullable: true, example: '***.***.***-25' })
  cpfMask: string | null
}

export class AdminOrderDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ example: 'K7M2QX' })
  code: string

  @ApiProperty({
    example: 'Brinco Ouro Pérola',
    description: 'Nomes dos itens, separados por vírgula'
  })
  productName: string

  @ApiProperty({
    type: 'integer',
    example: 2,
    description: 'Itens distintos do pedido'
  })
  itemCount: number

  @ApiProperty({ example: '2x Brinco, 1x Anel' })
  itemsSummary: string

  @ApiProperty({
    example: '45.50',
    description: 'Soma de quantidade × preço unitário, com 2 casas'
  })
  total: string

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus

  @ApiProperty({ enum: ['RESELLER', 'ADMIN'] })
  assignedTo: 'RESELLER' | 'ADMIN'

  @ApiProperty({
    enum: OrderAssignedBy,
    description: 'Como o pedido chegou ao destinatário (dado interno, só admin)'
  })
  assignedBy: OrderAssignedBy

  @ApiProperty({
    type: 'number',
    nullable: true,
    example: 12.4,
    description:
      'Distância aproximada em km até a revendedora (dado interno, só admin); null sem revendedora'
  })
  distanceKm: number | null

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  resellerId: string | null

  @ApiProperty({ type: String, nullable: true })
  resellerName: string | null

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  contactedAt: Date | null

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  waOpenedAt: Date | null

  @ApiProperty({ type: AdminOrderCustomerDto })
  customer: AdminOrderCustomerDto
}

export class AdminOrderPageDto {
  @ApiProperty({ type: [AdminOrderDto] })
  items: AdminOrderDto[]

  @ApiProperty({ type: 'number' })
  total: number

  @ApiProperty({ type: 'number' })
  page: number

  @ApiProperty({ type: 'number' })
  limit: number
}

export class SetOrderItemAvailabilityDto {
  @ApiProperty({
    enum: OrderItemAvailability,
    description: 'Conferência da peça: UNKNOWN (não conferida), HAVE ou MISSING'
  })
  @IsEnum(OrderItemAvailability)
  availability: OrderItemAvailability
}

/** Revendedora próxima com a peça: só nome e quantidade (sem contato, distância ou local). */
export class OrderNearbyHolderDto {
  @ApiProperty({ example: 'Ana Souza' })
  resellerName: string

  @ApiProperty({ type: 'integer', example: 3 })
  units: number
}

export class OrderItemPromotionDto {
  @ApiProperty({ example: 'Semana do Brinco' })
  name: string
}

export class OrderDetailItemDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ type: String, format: 'uuid' })
  productModelId: string

  @ApiProperty({ example: 'Brinco Ouro Pérola' })
  name: string

  @ApiProperty({ type: 'integer', example: 2 })
  quantity: number

  @ApiProperty({ example: '10.00' })
  unitPrice: string

  @ApiProperty({
    example: '3.00',
    description: 'Desconto das regras de carrinho nesta linha (todas somadas)'
  })
  discount: string

  @ApiProperty({
    example: '17.00',
    description: 'Quantidade × preço unitário menos o desconto da linha'
  })
  lineTotal: string

  @ApiProperty({
    type: String,
    nullable: true,
    example: '12.00',
    description:
      'Preço do modelo sem promoção no momento do pedido; null em pedido antigo'
  })
  basePrice: string | null

  @ApiProperty({
    type: () => OrderItemPromotionDto,
    nullable: true,
    description: 'Promoção aplicada ao item; null quando não houve'
  })
  promotion: OrderItemPromotionDto | null

  @ApiProperty({ enum: OrderItemAvailability })
  availability: OrderItemAvailability

  @ApiProperty({ type: 'integer', example: 0 })
  retiredQuantity: number

  @ApiProperty({
    type: [OrderNearbyHolderDto],
    description:
      'Só em item MISSING: outras revendedoras do raio da cliente com a peça; [] nos demais'
  })
  nearby: OrderNearbyHolderDto[]
}

export class OrderAppliedRuleDto {
  @ApiProperty({ example: 'XPTO 15%' })
  name: string

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'XPTO',
    description: 'Código do cupom; null em regra automática'
  })
  code: string | null

  @ApiProperty({ example: '25.00', description: 'Desconto total da regra' })
  discount: string
}

export class OrderDetailCustomerDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ example: 'Maria Souza' })
  name: string

  @ApiProperty({ type: String, nullable: true, example: '11987654321' })
  phone: string | null
}

export class OrderDetailDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ example: 'K7M2QX' })
  code: string

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date

  @ApiProperty({ description: 'Pedido trazido da migração do modelo antigo' })
  migrated: boolean

  @ApiProperty({ type: OrderDetailCustomerDto })
  customer: OrderDetailCustomerDto

  @ApiProperty({ enum: ['RESELLER', 'ADMIN'] })
  assignedTo: 'RESELLER' | 'ADMIN'

  @ApiProperty({
    example: '45.50',
    description: 'Total do pedido já com os descontos das regras'
  })
  total: string

  @ApiProperty({ type: [OrderDetailItemDto] })
  items: OrderDetailItemDto[]

  @ApiProperty({
    type: [OrderAppliedRuleDto],
    description: 'Regras de carrinho e cupom aplicados ao pedido'
  })
  appliedRules: OrderAppliedRuleDto[]
}

export class OrderConfirmationLineDto {
  @ApiProperty({ type: String, format: 'uuid' })
  itemId: string

  @ApiProperty()
  name: string

  @ApiProperty({ type: 'integer' })
  quantity: number

  @ApiProperty({
    description: 'Preço unitário gravado no pedido',
    example: '100.00'
  })
  orderUnitPrice: string

  @ApiProperty({
    description: 'Preço unitário atual do modelo',
    example: '120.00'
  })
  currentUnitPrice: string

  @ApiProperty({ description: 'O preço atual difere do preço do pedido' })
  changed: boolean

  @ApiProperty({
    description:
      'O limite de unidades da promoção do item esgotou: a venda sai pelo preço base atual'
  })
  limitExhausted: boolean

  @ApiProperty({
    description:
      'Desconto das regras de carrinho gravado no pedido nesta linha',
    example: '10.00'
  })
  orderDiscount: string

  @ApiProperty({
    description: 'Desconto das regras recalculado para a confirmação',
    example: '10.00'
  })
  discount: string
}

export class OrderConfirmationRuleDto {
  @ApiProperty({ type: String, nullable: true })
  code: string | null

  @ApiProperty()
  name: string

  @ApiProperty({
    description: 'Desconto da regra na confirmação',
    example: '10.00'
  })
  discount: string
}

export const RULE_LOST_KINDS = [
  'CONDITION_NOT_MET',
  'LIMIT_EXHAUSTED',
  'CUSTOMER_LIMIT',
  'RULE_UNAVAILABLE'
] as const

export class OrderConfirmationRuleLostDto {
  @ApiProperty({ type: String, nullable: true })
  code: string | null

  @ApiProperty()
  name: string

  @ApiProperty({
    enum: RULE_LOST_KINDS,
    enumName: 'RuleLostKind',
    description:
      'Por que a regra deixou de valer: condição não atendida, limite total esgotado, limite por cliente atingido ou regra indisponível'
  })
  kind: (typeof RULE_LOST_KINDS)[number]
}

export class OrderConfirmationPreviewDto {
  @ApiProperty({ type: [OrderConfirmationLineDto] })
  lines: OrderConfirmationLineDto[]

  @ApiProperty({
    description: 'Total com os preços do pedido',
    example: '200.00'
  })
  orderTotal: string

  @ApiProperty({ description: 'Total com os preços atuais', example: '220.00' })
  currentTotal: string

  @ApiProperty({
    description: 'Alguma linha mudou de preço ou de desconto, ou uma regra caiu'
  })
  changed: boolean

  @ApiProperty({
    type: [OrderConfirmationRuleDto],
    description: 'Regras de carrinho que continuam valendo na confirmação'
  })
  appliedRules: OrderConfirmationRuleDto[]

  @ApiProperty({
    type: [OrderConfirmationRuleLostDto],
    description: 'Regras do pedido que perdem o desconto na confirmação'
  })
  ruleLost: OrderConfirmationRuleLostDto[]
}

export class ConfirmOrderRetiredDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID()
  itemId: string

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: 20,
    description: 'Peças do item que ficam de fora (0 a quantidade do item)'
  })
  @IsInt()
  @Min(0)
  @Max(MAX_ORDER_ITEM_QUANTITY)
  quantity: number
}

export class ConfirmOrderPiecesDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID()
  itemId: string

  @ApiProperty({
    type: [String],
    description: 'Peças físicas escolhidas para o item (do modelo do item)'
  })
  @IsArray()
  @ArrayMaxSize(MAX_ORDER_ITEM_QUANTITY)
  @IsUUID('all', { each: true, message: 'Identificador de peça inválido.' })
  @ArrayUnique({ message: 'Há peças repetidas na lista.' })
  productIds: string[]
}

export class ConfirmOrderDto {
  @ApiPropertyOptional({ type: [ConfirmOrderRetiredDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ORDER_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => ConfirmOrderRetiredDto)
  retired?: ConfirmOrderRetiredDto[]

  @ApiProperty({ type: [ConfirmOrderPiecesDto] })
  @IsArray()
  @ArrayMaxSize(MAX_ORDER_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => ConfirmOrderPiecesDto)
  pieces: ConfirmOrderPiecesDto[]

  @ApiProperty({
    enum: ORDER_PRICE_MODES,
    description:
      'CURRENT = preço atual do modelo; KEEP_ORDER = preço do pedido (só administração, com motivo)'
  })
  @IsIn(ORDER_PRICE_MODES)
  priceMode: OrderPriceMode

  @ApiPropertyOptional({
    minLength: 5,
    maxLength: 500,
    description: 'Obrigatório (5 caracteres ou mais) com KEEP_ORDER'
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  keepPriceReason?: string

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-06' })
  @Type(() => Date)
  @IsDate({ message: 'Data da venda deve ser uma data válida.' })
  @IsNotEmpty({ message: 'Data da venda é obrigatória.' })
  saleDate: Date

  @ApiProperty({
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
    example: PaymentMethod.PIX
  })
  @IsEnum(PaymentMethod, { message: 'Forma de pagamento inválida.' })
  @IsNotEmpty({ message: 'Forma de pagamento é obrigatória.' })
  paymentMethod: PaymentMethod

  @ApiProperty({ type: Number, default: 1 })
  @Type(() => Number)
  @IsNumber({}, { message: 'Número de parcelas deve ser numérico.' })
  @IsPositive({ message: 'Número de parcelas deve ser maior que zero.' })
  @IsInt({ message: 'Número de parcelas deve ser inteiro.' })
  @Min(1, { message: 'Número de parcelas deve ser no mínimo 1.' })
  @Max(24, { message: 'Número de parcelas deve ser no máximo 24.' })
  numberInstallments: number = 1

  @ApiProperty({ type: Number, default: 0 })
  @Type(() => Number)
  @IsNumber({}, { message: 'Intervalo de parcelas deve ser numérico.' })
  @IsInt({ message: 'Intervalo de parcelas deve ser inteiro.' })
  @Min(0, { message: 'Intervalo de parcelas deve ser no mínimo 0 dias.' })
  installmentsInterval: number = 0
}

export class ConfirmOrderResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  saleId: string
}
