import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsEnum, IsNumber, IsOptional } from 'class-validator'
import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

/** Valores omitidos mantêm o que já está gravado; `null` limpa o campo. Faixas validadas no caso de uso (422). */
export class UpsertModelSupplierSpecDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Peso por peça (g), 3 casas'
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  agreedWeightG?: number | null

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Milésimos de banho, 1 casa'
  })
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

  @ApiPropertyOptional({
    type: Number,
    description: 'Tolerância de peso em % (0 a 100); padrão 5'
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  weightTolerancePct?: number
}

export class ModelSupplierSpecDto {
  @ApiProperty() id: UUID
  @ApiProperty() modelId: UUID
  @ApiProperty() supplierId: UUID
  @ApiProperty() supplierName: string
  @ApiProperty({ type: Number, nullable: true }) agreedWeightG: number | null
  @ApiProperty({ type: Number, nullable: true })
  agreedPlatingMilesimos: number | null
  @ApiProperty({ enum: BaseMetal, enumName: 'BaseMetal', nullable: true })
  agreedBaseMetal: BaseMetal | null
  @ApiProperty() weightTolerancePct: number
}
