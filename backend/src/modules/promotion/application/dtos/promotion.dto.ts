import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator'
import {
  PromotionKind,
  PromotionStatus
} from '@/modules/promotion/domain/promotion.types'

export const PROMOTION_NAME_MAX = 120
export const MAX_PROMOTION_TARGETS = 50

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value

export class PromotionTargetInputDto {
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id da peça é inválido.' })
  productModelId?: string

  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id da categoria é inválido.' })
  categoryId?: string

  @ApiProperty({
    type: String,
    example: '160.00',
    description:
      'Preço fixo (só alvo por peça) ou percentual de desconto (menor que 100), com até 2 casas'
  })
  @IsString({ message: 'Valor inválido.' })
  @MaxLength(13, { message: 'Valor inválido.' })
  value: string

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Limite de unidades; só em alvo por peça. Vazio = sem limite'
  })
  @IsOptional()
  @IsNumber({}, { message: 'O limite de unidades deve ser um número.' })
  @Max(1_000_000, {
    message: 'O limite de unidades pode ser no máximo 1000000.'
  })
  unitLimit?: number | null
}

export class UpdatePromotionTargetDto extends PromotionTargetInputDto {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'Id de um alvo existente (obrigatório para editar um já iniciado)'
  })
  @IsOptional()
  @IsUUID(undefined, { message: 'O id do alvo é inválido.' })
  id?: string
}

export class CreatePromotionDto {
  @ApiProperty({ type: String, maxLength: PROMOTION_NAME_MAX })
  @Transform(trim)
  @IsString({ message: 'O nome é obrigatório.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @MaxLength(PROMOTION_NAME_MAX, {
    message: `O nome pode ter no máximo ${PROMOTION_NAME_MAX} caracteres.`
  })
  name: string

  @ApiProperty({ enum: PromotionKind })
  @IsEnum(PromotionKind, { message: 'Tipo de promoção inválido.' })
  kind: PromotionKind

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt: Date

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt: Date

  @ApiProperty({ type: [PromotionTargetInputDto] })
  @IsArray({ message: 'Informe os alvos da promoção.' })
  @ArrayMaxSize(MAX_PROMOTION_TARGETS, {
    message: `No máximo ${MAX_PROMOTION_TARGETS} alvos por promoção.`
  })
  @ValidateNested({ each: true })
  @Type(() => PromotionTargetInputDto)
  targets: PromotionTargetInputDto[]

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

export class UpdatePromotionDto {
  @ApiPropertyOptional({ type: String, maxLength: PROMOTION_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'O nome é obrigatório.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @MaxLength(PROMOTION_NAME_MAX, {
    message: `O nome pode ter no máximo ${PROMOTION_NAME_MAX} caracteres.`
  })
  name?: string

  @ApiPropertyOptional({
    enum: PromotionKind,
    description: 'Só antes de a promoção começar'
  })
  @IsOptional()
  @IsEnum(PromotionKind, { message: 'Tipo de promoção inválido.' })
  kind?: PromotionKind

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Só antes de a promoção começar'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt?: Date

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Sempre (exceto promoção encerrada à mão)'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt?: Date

  @ApiPropertyOptional({
    type: [UpdatePromotionTargetDto],
    description:
      'Lista completa. Antes de começar troca alvos e valores; depois de começar só aceita os mesmos alvos (por id) com o mesmo valor e limite igual ou maior (vazio = sem limite)'
  })
  @IsOptional()
  @IsArray({ message: 'Informe os alvos da promoção.' })
  @ArrayMaxSize(MAX_PROMOTION_TARGETS, {
    message: `No máximo ${MAX_PROMOTION_TARGETS} alvos por promoção.`
  })
  @ValidateNested({ each: true })
  @Type(() => UpdatePromotionTargetDto)
  targets?: UpdatePromotionTargetDto[]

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

export class PromotionPageQueryDto {
  @ApiPropertyOptional({ enum: PromotionStatus })
  @IsOptional()
  @IsEnum(PromotionStatus, { message: 'Situação inválida.' })
  status?: PromotionStatus

  @ApiPropertyOptional({ description: 'Texto no nome da promoção' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(PROMOTION_NAME_MAX)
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

export class PromotionTargetDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  productModelId: string | null

  @ApiProperty({ type: String, nullable: true })
  productModelName: string | null

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  categoryId: string | null

  @ApiProperty({ type: String, nullable: true })
  categoryName: string | null

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Preço base atual da peça (só alvo por peça)'
  })
  basePrice: string | null

  @ApiProperty({ type: String, example: '160.00' })
  value: string

  @ApiProperty({ type: Number, nullable: true })
  unitLimit: number | null

  @ApiProperty({ type: Number })
  consumed: number

  @ApiProperty({
    type: Number,
    description:
      'Unidades reservadas: pedidos CONTACTED e NEW com menos de 48 h'
  })
  reserved: number

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'limite - consumidas - reservadas (mínimo 0); null = sem limite'
  })
  remaining: number | null
}

export class PromotionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ type: String })
  name: string

  @ApiProperty({ enum: PromotionKind })
  kind: PromotionKind

  @ApiProperty({ enum: PromotionStatus })
  status: PromotionStatus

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

  @ApiProperty({ type: [PromotionTargetDto] })
  targets: PromotionTargetDto[]
}

export class PromotionPageDto {
  @ApiProperty({ type: [PromotionDto] })
  items: PromotionDto[]

  @ApiProperty({ type: Number })
  total: number

  @ApiProperty({ type: Number })
  page: number

  @ApiProperty({ type: Number })
  limit: number
}

export class PromotionDraftTargetDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  productModelId: string | null

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  categoryId: string | null

  @ApiProperty({ type: String })
  value: string

  @ApiProperty({ type: Number, nullable: true })
  unitLimit: number | null
}

/** Rascunho de "duplicar": nada é gravado; as datas ficam para o formulário. */
export class PromotionDraftDto {
  @ApiProperty({ type: String })
  name: string

  @ApiProperty({ enum: PromotionKind })
  kind: PromotionKind

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt: Date | null

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endsAt: Date | null

  @ApiProperty({ type: [PromotionDraftTargetDto] })
  targets: PromotionDraftTargetDto[]
}
