import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf
} from 'class-validator'
import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import {
  Criterion,
  ItemSpecStatus
} from '@/modules/specs/domain/services/evaluate-item-spec'

/** Omitido mantém; `null` limpa. A cópia do combinado nasce na primeira gravação. */
export class UpsertBatchItemSpecDto {
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  agreedWeightG?: number | null

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  agreedPlatingMilesimos?: number | null

  @ApiPropertyOptional({
    enum: BaseMetal,
    enumName: 'BaseMetal',
    nullable: true
  })
  @IsOptional()
  @IsEnum(BaseMetal)
  agreedBaseMetal?: BaseMetal | null

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  weightTolerancePct?: number

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Peso médio pesado (g por peça)'
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  measuredAvgWeightG?: number | null

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  declaredPlatingMilesimos?: number | null

  @ApiPropertyOptional({
    enum: BaseMetal,
    enumName: 'BaseMetal',
    nullable: true
  })
  @IsOptional()
  @IsEnum(BaseMetal)
  declaredBaseMetal?: BaseMetal | null

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Referência do laudo'
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reportRef?: string | null
}

export class SetProductMeasuredWeightDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Peso da peça (g); null remove o peso próprio'
  })
  @ValidateIf((_o, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 3 })
  measuredWeightG: number | null
}

export class ProductMeasuredWeightDto {
  @ApiProperty() productId: UUID
  @ApiProperty({ type: Number, nullable: true }) measuredWeightG: number | null
}

export class ItemSpecCriteriaDto {
  @ApiProperty({ enum: ['OK', 'OUT', 'NO_DATA'] }) weight: Criterion
  @ApiProperty({ enum: ['OK', 'OUT', 'NO_DATA'] }) plating: Criterion
  @ApiProperty({ enum: ['OK', 'OUT', 'NO_DATA'] }) metal: Criterion
}

export class ItemSpecEvaluationDto {
  @ApiProperty({ enum: ['WITHIN', 'OUT', 'NOT_CONFERRED'] })
  status: ItemSpecStatus
  @ApiProperty({ type: ItemSpecCriteriaDto }) criteria: ItemSpecCriteriaDto
  @ApiProperty({ type: Number, nullable: true })
  weightDeviationPct: number | null
}

export class BatchItemSpecDto {
  @ApiProperty() modelId: UUID
  @ApiProperty() modelName: string
  @ApiProperty({
    description: 'Peças do lote deste modelo (sem as nascidas de troca)'
  })
  pieceCount: number
  @ApiProperty({ type: Number, nullable: true }) agreedWeightG: number | null
  @ApiProperty({ type: Number, nullable: true })
  agreedPlatingMilesimos: number | null
  @ApiProperty({ enum: BaseMetal, enumName: 'BaseMetal', nullable: true })
  agreedBaseMetal: BaseMetal | null
  @ApiProperty() tolerancePct: number
  @ApiProperty({ type: Number, nullable: true }) measuredAvgWeightG:
    | number
    | null
  @ApiProperty({ type: Number, nullable: true })
  declaredPlatingMilesimos: number | null
  @ApiProperty({ enum: BaseMetal, enumName: 'BaseMetal', nullable: true })
  declaredBaseMetal: BaseMetal | null
  @ApiProperty({ type: String, nullable: true }) reportRef: string | null
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  conferredAt: Date | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Média das peças usando o peso próprio quando houver, senão o padrão do item'
  })
  effectiveAvgWeightG: number | null
  @ApiProperty({ type: ItemSpecEvaluationDto })
  evaluation: ItemSpecEvaluationDto
}
