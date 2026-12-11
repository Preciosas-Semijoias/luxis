import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { UUID } from 'crypto'
import { QualityOccurrenceDto } from '@/modules/quality/application/dtos/quality-occurrence.dto'
import {
  OPEN_BLOCKERS,
  OpenBlocker
} from '@/modules/quality/domain/services/open-blockers'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

export class ModelSupplierComparisonDto {
  @ApiProperty() supplierId: UUID
  @ApiProperty() supplierName: string
  @ApiProperty({ type: Number, nullable: true }) agreedWeightG: number | null
  @ApiProperty({ type: Number, nullable: true })
  agreedPlatingMilesimos: number | null
  @ApiProperty({ enum: BaseMetal, enumName: 'BaseMetal', nullable: true })
  agreedBaseMetal: BaseMetal | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Peso médio por peça, ponderado pelas peças contáveis, só itens conferidos'
  })
  avgMeasuredWeightG: number | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Desvio médio de peso (%), ponderado pelas peças contáveis, só itens conferidos'
  })
  weightDeviationPct: number | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Desvio médio de peso em módulo (%), ponderado pelas peças contáveis: +5% e -5% não se anulam'
  })
  avgAbsWeightDeviationPct: number | null
  @ApiProperty() itemsConferred: number
  @ApiProperty() itemsOutOfSpec: number
  @ApiProperty({ description: 'Ocorrências OUT_OF_SPEC não canceladas' })
  outOfSpecOccurrences: number
}

export class OpenOutOfSpecOccurrencesDto {
  @ApiPropertyOptional({ description: 'Observação gravada em cada ocorrência' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string
}

export class SkippedPieceDto {
  @ApiProperty() productId: UUID
  @ApiProperty() serialNumber: string
  @ApiProperty({ enum: OPEN_BLOCKERS, enumName: 'OutOfSpecSkipReason' })
  reason: OpenBlocker
}

export class FailedPieceDto {
  @ApiProperty() productId: UUID
  @ApiProperty() serialNumber: string
  @ApiProperty({ description: 'Mensagem em pt da falha inesperada' })
  message: string
}

export class OpenOutOfSpecOccurrencesResultDto {
  @ApiProperty({ type: [QualityOccurrenceDto] })
  opened: QualityOccurrenceDto[]
  @ApiProperty({ type: [SkippedPieceDto] })
  skipped: SkippedPieceDto[]
  @ApiProperty({
    type: [FailedPieceDto],
    description:
      'Peças em que o `open` falhou por erro inesperado; as demais seguem em `opened`/`skipped`'
  })
  failed: FailedPieceDto[]
}
