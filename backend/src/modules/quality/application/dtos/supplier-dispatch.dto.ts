import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min
} from 'class-validator'
import { UUID } from 'crypto'
import { QualityOccurrenceDto } from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { DispatchStatus } from '@/modules/quality/domain/enums/dispatch-status.enum'
import { MAX_MONEY } from '@/modules/quality/domain/services/resolution-rules'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'

export class CreateSupplierDispatchDto {
  @ApiProperty({ description: 'Fornecedor que recebe a remessa' })
  @IsUUID()
  supplierId: UUID

  @ApiPropertyOptional({ description: 'Observações da remessa' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string

  @ApiPropertyOptional({
    type: [String],
    description:
      'Ocorrências OPEN já incluídas na criação (tudo ou nada: uma inválida cancela a remessa)'
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  occurrenceIds?: UUID[]
}

export class AddOccurrencesToDispatchDto {
  @ApiProperty({ type: [String], description: 'Ocorrências OPEN a incluir' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  occurrenceIds: UUID[]
}

export class ResolveDispatchItemDto {
  @ApiProperty({ enum: QualityOutcome, enumName: 'QualityOutcome' })
  @IsEnum(QualityOutcome)
  outcome: QualityOutcome

  @ApiPropertyOptional({
    description: 'Custo do rebanho (REBATHED); padrão 0, nunca negativo'
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_MONEY)
  rebathCost?: number

  @ApiPropertyOptional({
    description:
      'Valor reembolsado (obrigatório em REFUNDED; de 0 até o custo da peça)'
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_MONEY)
  refundAmount?: number
}

export class SupplierDispatchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: UUID

  @ApiPropertyOptional({ enum: DispatchStatus, enumName: 'DispatchStatus' })
  @IsOptional()
  @IsEnum(DispatchStatus)
  status?: DispatchStatus
}

export class SupplierDispatchDto {
  @ApiProperty() id: UUID
  @ApiProperty() supplierId: UUID
  @ApiProperty() supplierName: string
  @ApiProperty({ enum: DispatchStatus, enumName: 'DispatchStatus' })
  status: DispatchStatus
  @ApiProperty({ type: String, nullable: true }) notes: string | null
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sentAt: Date | null
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closedAt: Date | null
  @ApiProperty() itemCount: number
  @ApiProperty({ description: 'Itens já conferidos' }) returnedCount: number
  @ApiProperty({ description: 'Itens sem desfecho' }) pendingCount: number
}

export class SupplierDispatchItemDto {
  @ApiProperty() id: UUID
  @ApiProperty({ type: QualityOccurrenceDto })
  occurrence: QualityOccurrenceDto
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sentAt: Date | null
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  returnedAt: Date | null
}

export class SupplierDispatchDetailDto extends SupplierDispatchDto {
  @ApiProperty({ type: [SupplierDispatchItemDto] })
  items: SupplierDispatchItemDto[]
}
