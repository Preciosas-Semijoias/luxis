import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength
} from 'class-validator'
import { UUID } from 'crypto'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'

export class OpenQualityOccurrenceDto {
  @ApiProperty({ description: 'ID da peça (precisa estar em estoque)' })
  @IsUUID()
  productId: UUID

  @ApiProperty({ enum: QualityReason, enumName: 'QualityReason' })
  @IsEnum(QualityReason)
  reason: QualityReason

  @ApiPropertyOptional({ description: 'Texto livre (motivo OTHER)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reasonNote?: string

  @ApiProperty({ enum: QualityOrigin, enumName: 'QualityOrigin' })
  @IsEnum(QualityOrigin)
  origin: QualityOrigin

  @ApiPropertyOptional({ description: 'Devolução que originou o problema' })
  @IsOptional()
  @IsUUID()
  returnId?: UUID
}

export class QualityOccurrenceQueryDto {
  @ApiPropertyOptional({ enum: OccurrenceStatus, enumName: 'OccurrenceStatus' })
  @IsOptional()
  @IsEnum(OccurrenceStatus)
  status?: OccurrenceStatus

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: UUID
}

export class QualityOccurrenceDto {
  @ApiProperty() id: UUID
  @ApiProperty() productId: UUID
  @ApiProperty() serialNumber: string
  @ApiProperty() modelName: string
  @ApiProperty() supplierId: UUID
  @ApiProperty() supplierName: string
  @ApiProperty({ enum: QualityReason, enumName: 'QualityReason' })
  reason: QualityReason
  @ApiProperty({ type: String, nullable: true }) reasonNote: string | null
  @ApiProperty({ enum: QualityOrigin, enumName: 'QualityOrigin' })
  origin: QualityOrigin
  @ApiProperty({ enum: OccurrenceStatus, enumName: 'OccurrenceStatus' })
  status: OccurrenceStatus
  @ApiProperty({
    enum: QualityOutcome,
    enumName: 'QualityOutcome',
    nullable: true
  })
  outcome: QualityOutcome | null
  @ApiProperty() rebathCost: number
  @ApiProperty({ type: Number, nullable: true }) refundAmount: number | null
  @ApiProperty() unitCost: number
  @ApiProperty({ description: 'Custo com o fornecedor desta ocorrência' })
  supplierCost: number
  @ApiProperty({ type: String, format: 'date-time' }) openedAt: Date
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closedAt: Date | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Dias desde o primeiro envio ao fornecedor (null se não enviada)'
  })
  daysAtSupplier: number | null
}
