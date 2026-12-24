import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator'
import { CART_RULE_NAME_MAX } from '@/modules/cart-rule/application/services/cart-rule-input'
import { CartRuleStatus } from '@/modules/cart-rule/domain/cart-rule-status'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value

export class CartRuleScopeDto {
  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray({ message: 'A lista de peças do escopo é inválida.' })
  @ArrayMaxSize(200, { message: 'No máximo 200 peças no escopo.' })
  @IsUUID(undefined, { each: true, message: 'O id da peça é inválido.' })
  models?: string[]

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray({ message: 'A lista de categorias do escopo é inválida.' })
  @ArrayMaxSize(200, { message: 'No máximo 200 categorias no escopo.' })
  @IsUUID(undefined, { each: true, message: 'O id da categoria é inválido.' })
  categories?: string[]

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Catálogo todo (domina modelos e categorias)'
  })
  @IsOptional()
  @IsBoolean({ message: 'Escopo inválido.' })
  all?: boolean
}

const PARAMS_DOC =
  'Por tipo. ORDER_DISCOUNT: { discountKind: PERCENT|AMOUNT, value, maxDiscount?, tiers?: [{ by: ITEMS|TOTAL, min, value }] } (faixas todas do mesmo critério, mínimo crescente). BUY_X_GET_Y: { buy, get, percentOff? } (inteiros positivos; percentual em (0, 100], padrão 100.00). BUNDLE: { items: [{ productModelId, quantity }], bundlePrice } (ao menos 2 unidades, sem modelo repetido, preço abaixo da soma dos preços atuais). Dinheiro e percentual são strings com até 2 casas.'

export class CreateCartRuleDto {
  @ApiProperty({ type: String, maxLength: CART_RULE_NAME_MAX })
  @Transform(trim)
  @IsString({ message: 'O nome é obrigatório.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @MaxLength(CART_RULE_NAME_MAX, {
    message: `O nome pode ter no máximo ${CART_RULE_NAME_MAX} caracteres.`
  })
  name: string

  @ApiProperty({ enum: CartRuleKind })
  @IsEnum(CartRuleKind, { message: 'Tipo de regra inválido.' })
  kind: CartRuleKind

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Código do cupom: 3 a 32 caracteres [A-Z0-9_-] (aparado e em maiúsculas). Ausente ou null = regra automática; vazio é inválido. Único sem diferenciar maiúsculas (409).'
  })
  @IsOptional()
  @IsString({ message: 'O código deve ser um texto.' })
  code?: string | null

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt: Date

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt: Date

  @ApiProperty({ type: CartRuleScopeDto })
  @IsObject({ message: 'Informe o escopo da regra.' })
  @ValidateNested()
  @Type(() => CartRuleScopeDto)
  scope: CartRuleScopeDto

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @IsBoolean({ message: 'Excluir promovidas deve ser verdadeiro ou falso.' })
  excludePromoted?: boolean

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean({ message: 'Somável deve ser verdadeiro ou falso.' })
  stackable?: boolean

  @ApiPropertyOptional({
    type: Number,
    default: 100,
    minimum: 0,
    maximum: 10000
  })
  @IsOptional()
  @IsNumber({}, { message: 'A prioridade deve ser um número.' })
  priority?: number

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Limite total de usos (1 a 1.000.000); vazio = sem limite'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O limite de usos deve ser um número.' })
  maxUses?: number | null

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Usos por cliente (>= 1). Omitido em cupom (regra com código) = 1; null = sem limite'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O limite por cliente deve ser um número.' })
  perCustomerUses?: number | null

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @IsBoolean({ message: 'Primeira compra deve ser verdadeiro ou falso.' })
  firstPurchaseOnly?: boolean

  @ApiPropertyOptional({ type: String, nullable: true, example: '300.00' })
  @IsOptional()
  @IsString({ message: 'O valor mínimo do pedido é inválido.' })
  minOrderTotal?: string | null

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({}, { message: 'O mínimo de peças deve ser um número.' })
  minItems?: number | null

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: PARAMS_DOC
  })
  @IsObject({ message: 'Informe os parâmetros da regra.' })
  params: Record<string, unknown>

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'Regra exclusiva dessas clientes (vazio = vale para todas)'
  })
  @IsOptional()
  @IsArray({ message: 'A lista de clientes é inválida.' })
  @ArrayMaxSize(200, { message: 'No máximo 200 clientes exclusivas.' })
  @IsUUID(undefined, { each: true, message: 'O id da cliente é inválido.' })
  customerIds?: string[]

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Campanha à qual a oferta se liga (opcional; `null` desliga). As datas precisam ficar dentro da janela da campanha (409 OFFER_OUTSIDE_CAMPAIGN_WINDOW).'
  })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id da campanha é inválido.' })
  campaignId?: string | null
}

export class UpdateCartRuleDto {
  @ApiPropertyOptional({ type: String, maxLength: CART_RULE_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'O nome é obrigatório.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @MaxLength(CART_RULE_NAME_MAX, {
    message: `O nome pode ter no máximo ${CART_RULE_NAME_MAX} caracteres.`
  })
  name?: string

  @ApiPropertyOptional({
    enum: CartRuleKind,
    description: 'Só antes de começar'
  })
  @IsOptional()
  @IsEnum(CartRuleKind, { message: 'Tipo de regra inválido.' })
  kind?: CartRuleKind

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Só antes de começar; null remove o código (regra automática)'
  })
  @IsOptional()
  @IsString({ message: 'O código deve ser um texto.' })
  code?: string | null

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Só antes de começar'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt?: Date

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'Sempre (exceto regra encerrada à mão); estender um prazo já vencido é permitido'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt?: Date

  @ApiPropertyOptional({
    type: CartRuleScopeDto,
    description: 'Só antes de começar'
  })
  @IsOptional()
  @IsObject({ message: 'Informe o escopo da regra.' })
  @ValidateNested()
  @Type(() => CartRuleScopeDto)
  scope?: CartRuleScopeDto

  @ApiPropertyOptional({ type: Boolean, description: 'Só antes de começar' })
  @IsOptional()
  @IsBoolean({ message: 'Excluir promovidas deve ser verdadeiro ou falso.' })
  excludePromoted?: boolean

  @ApiPropertyOptional({ type: Boolean, description: 'Só antes de começar' })
  @IsOptional()
  @IsBoolean({ message: 'Somável deve ser verdadeiro ou falso.' })
  stackable?: boolean

  @ApiPropertyOptional({ type: Number, description: 'Só antes de começar' })
  @IsOptional()
  @IsNumber({}, { message: 'A prioridade deve ser um número.' })
  priority?: number

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Omitido mantém o limite. Antes de começar troca; depois só aumenta (null remove o limite)'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O limite de usos deve ser um número.' })
  maxUses?: number | null

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Omitido mantém. Antes de começar troca; depois só aumenta (null remove o limite)'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O limite por cliente deve ser um número.' })
  perCustomerUses?: number | null

  @ApiPropertyOptional({ type: Boolean, description: 'Só antes de começar' })
  @IsOptional()
  @IsBoolean({ message: 'Primeira compra deve ser verdadeiro ou falso.' })
  firstPurchaseOnly?: boolean

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Só antes de começar'
  })
  @IsOptional()
  @IsString({ message: 'O valor mínimo do pedido é inválido.' })
  minOrderTotal?: string | null

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Só antes de começar'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O mínimo de peças deve ser um número.' })
  minItems?: number | null

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: `Só antes de começar. ${PARAMS_DOC}`
  })
  @IsOptional()
  @IsObject({ message: 'Informe os parâmetros da regra.' })
  params?: Record<string, unknown>

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'Só antes de começar'
  })
  @IsOptional()
  @IsArray({ message: 'A lista de clientes é inválida.' })
  @ArrayMaxSize(200, { message: 'No máximo 200 clientes exclusivas.' })
  @IsUUID(undefined, { each: true, message: 'O id da cliente é inválido.' })
  customerIds?: string[]

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Campanha à qual a oferta se liga (opcional; `null` desliga). As datas precisam ficar dentro da janela da campanha (409 OFFER_OUTSIDE_CAMPAIGN_WINDOW).'
  })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id da campanha é inválido.' })
  campaignId?: string | null
}

export class CartRulePageQueryDto {
  @ApiPropertyOptional({ enum: CartRuleStatus })
  @IsOptional()
  @IsEnum(CartRuleStatus, { message: 'Situação inválida.' })
  status?: CartRuleStatus

  @ApiPropertyOptional({ enum: CartRuleKind })
  @IsOptional()
  @IsEnum(CartRuleKind, { message: 'Tipo de regra inválido.' })
  kind?: CartRuleKind

  @ApiPropertyOptional({ description: 'Texto no nome ou no código' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CART_RULE_NAME_MAX)
  q?: string

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description: 'Só as ligadas a esta campanha'
  })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id da campanha é inválido.' })
  campaignId?: string

  @ApiPropertyOptional({ type: Number, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number

  @ApiPropertyOptional({ type: Number, default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number
}

export class CartRuleUsageDto {
  @ApiProperty({
    type: Number,
    description: 'Usos já consumidos (confirmados)'
  })
  consumed: number

  @ApiProperty({
    type: Number,
    description: 'Pedidos com a regra: CONTACTED e NEW com menos de 48 h'
  })
  reserved: number

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'limite - consumidos - reservados (mínimo 0); null = sem limite'
  })
  remaining: number | null

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Limite de usos por cliente; null = sem limite'
  })
  perCustomer: number | null
}

export class CartRuleDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ type: String })
  name: string

  @ApiProperty({ enum: CartRuleKind })
  kind: CartRuleKind

  @ApiProperty({ type: String, nullable: true })
  code: string | null

  @ApiProperty({ enum: CartRuleStatus })
  status: CartRuleStatus

  @ApiProperty({ type: String, format: 'date-time' })
  startsAt: Date

  @ApiProperty({ type: String, format: 'date-time' })
  endsAt: Date

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endedAt: Date | null

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  campaignId: string | null

  @ApiProperty({ type: String, nullable: true })
  campaignName: string | null

  @ApiProperty({ type: CartRuleScopeDto })
  scope: CartRuleScopeDto

  @ApiProperty({ type: Boolean })
  excludePromoted: boolean

  @ApiProperty({ type: Boolean })
  stackable: boolean

  @ApiProperty({ type: Number })
  priority: number

  @ApiProperty({ type: Number, nullable: true })
  maxUses: number | null

  @ApiProperty({ type: Number, nullable: true })
  perCustomerUses: number | null

  @ApiProperty({ type: Boolean })
  firstPurchaseOnly: boolean

  @ApiProperty({ type: String, nullable: true, example: '300.00' })
  minOrderTotal: string | null

  @ApiProperty({ type: Number, nullable: true })
  minItems: number | null

  @ApiProperty({ type: 'object', additionalProperties: true })
  params: Record<string, unknown>

  @ApiProperty({ type: [String], format: 'uuid' })
  customerIds: string[]

  @ApiProperty({ type: CartRuleUsageDto })
  usage: CartRuleUsageDto
}

export class CartRulePageDto {
  @ApiProperty({ type: [CartRuleDto] })
  items: CartRuleDto[]

  @ApiProperty({ type: Number })
  total: number

  @ApiProperty({ type: Number })
  page: number

  @ApiProperty({ type: Number })
  limit: number
}

/** Rascunho de "duplicar": nada é gravado; código e datas ficam para o formulário. */
export class CartRuleDraftDto {
  @ApiProperty({ type: String })
  name: string

  @ApiProperty({ enum: CartRuleKind })
  kind: CartRuleKind

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Sempre vazio (o código é único e a cópia precisa de um novo)'
  })
  code: string | null

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt: Date | null

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endsAt: Date | null

  @ApiProperty({ type: CartRuleScopeDto })
  scope: CartRuleScopeDto

  @ApiProperty({ type: Boolean })
  excludePromoted: boolean

  @ApiProperty({ type: Boolean })
  stackable: boolean

  @ApiProperty({ type: Number })
  priority: number

  @ApiProperty({ type: Number, nullable: true })
  maxUses: number | null

  @ApiProperty({ type: Number, nullable: true })
  perCustomerUses: number | null

  @ApiProperty({ type: Boolean })
  firstPurchaseOnly: boolean

  @ApiProperty({ type: String, nullable: true })
  minOrderTotal: string | null

  @ApiProperty({ type: Number, nullable: true })
  minItems: number | null

  @ApiProperty({ type: 'object', additionalProperties: true })
  params: Record<string, unknown>

  @ApiProperty({ type: [String], format: 'uuid' })
  customerIds: string[]
}
