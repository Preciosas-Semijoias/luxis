import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested
} from 'class-validator'
import {
  COUPON_MAX_LENGTH,
  CreateOrderItemDto,
  MAX_ORDER_ITEMS
} from '@/modules/order/application/dtos/order.dto'
import type { CartHintKind } from '@/modules/cart-rule/domain/cart-rule.types'

const HINT_KINDS: CartHintKind[] = [
  'MISSING_TOTAL',
  'MISSING_ITEMS',
  'COUPON_UNKNOWN',
  'COUPON_NOT_STARTED',
  'COUPON_ENDED',
  'COUPON_EXHAUSTED',
  'COUPON_NOT_ELIGIBLE',
  'COUPON_NOT_FIRST_PURCHASE'
]

export class CartQuoteRequestDto {
  @ApiProperty({
    type: () => [CreateOrderItemDto],
    minItems: 1,
    maxItems: MAX_ORDER_ITEMS,
    description:
      'Carrinho: mesmos limites do checkout (20 itens distintos, 1 a 20 por item).'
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
    description: 'Cupom (sem diferenciar maiúsculas)'
  })
  @IsOptional()
  @IsString()
  @MaxLength(COUPON_MAX_LENGTH)
  coupon?: string
}

export class CartQuoteLineDto {
  @ApiProperty({ example: 'brinco-ouro-perola' })
  slug: string

  @ApiProperty({ example: 'Brinco Ouro Pérola' })
  name: string

  @ApiProperty({ type: 'integer', example: 2 })
  quantity: number

  @ApiProperty({
    example: '80.00',
    description:
      'Preço por peça já com a promoção (antes das regras de carrinho)'
  })
  unitPrice: string

  @ApiProperty({
    example: '120.00',
    description: 'Preço do modelo sem promoção'
  })
  basePrice: string

  @ApiProperty({
    description: 'Esta linha vem de uma promoção por peça vigente'
  })
  promoted: boolean

  @ApiProperty({
    example: '16.00',
    description: 'Desconto das regras de carrinho nesta linha (todas somadas)'
  })
  discount: string

  @ApiProperty({
    example: '144.00',
    description: 'Quantidade × preço unitário menos o desconto'
  })
  lineTotal: string
}

export class CartQuoteAppliedDto {
  @ApiProperty({ type: String, format: 'uuid' })
  ruleId: string

  @ApiProperty({ type: String, nullable: true, example: 'XPTO' })
  code: string | null

  @ApiProperty({ example: 'XPTO 10%' })
  name: string

  @ApiProperty({ example: '25.00' })
  discount: string
}

export class CartQuoteHintDto {
  @ApiProperty({ enum: HINT_KINDS, enumName: 'CartHintKind' })
  kind: CartHintKind

  @ApiPropertyOptional({ example: 'XPTO' })
  code?: string

  @ApiPropertyOptional({
    type: 'integer',
    description: 'MISSING_TOTAL: centavos que faltam para a regra valer'
  })
  missingCents?: number

  @ApiPropertyOptional({
    type: 'integer',
    description: 'MISSING_ITEMS: peças que faltam para a regra valer'
  })
  missingItems?: number

  @ApiProperty({
    example: 'Faltam R$ 50,00 para ganhar este desconto.',
    description: 'Texto pronto em pt-BR'
  })
  message: string
}

export class CartQuoteDto {
  @ApiProperty({ type: [CartQuoteLineDto] })
  lines: CartQuoteLineDto[]

  @ApiProperty({
    type: [String],
    description: 'Slugs inexistentes ou sem preço/fora do catálogo'
  })
  unavailable: string[]

  @ApiProperty({ type: [CartQuoteAppliedDto] })
  applied: CartQuoteAppliedDto[]

  @ApiProperty({ type: [CartQuoteHintDto] })
  hints: CartQuoteHintDto[]

  @ApiProperty({
    example: '250.00',
    description: 'Soma das linhas antes das regras'
  })
  subtotal: string

  @ApiProperty({
    example: '225.00',
    description: 'Subtotal menos os descontos das regras'
  })
  total: string
}
