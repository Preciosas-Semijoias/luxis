import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  IsArray,
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min
} from 'class-validator'
import { UUID } from 'crypto'

export const PRODUCT_SORT_FIELDS = [
  'serialNumber',
  'tag',
  'status',
  'unitCost',
  'salePrice',
  'modelName',
  'arrivalDate'
] as const
export type ProductSortField = (typeof PRODUCT_SORT_FIELDS)[number]

/** Aceita `a,b` ou `a&a=b` e entrega sempre uma lista. */
const toList = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined
  const raw = Array.isArray(value) ? value : [value]
  return raw.flatMap((item) => String(item).split(',')).filter(Boolean)
}

export class ProductPageQueryDto {
  @ApiPropertyOptional({ type: 'number', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number

  @ApiPropertyOptional({
    type: 'number',
    default: 50,
    minimum: 1,
    maximum: 200
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  @ApiPropertyOptional({
    description: 'Busca por número de série ou nome do modelo.',
    maxLength: 80
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string

  @ApiPropertyOptional({
    description: `Ordenação "campo:asc|desc". Campos: ${PRODUCT_SORT_FIELDS.join(', ')}.`,
    example: 'serialNumber:asc'
  })
  @IsOptional()
  @Matches(new RegExp(`^(${PRODUCT_SORT_FIELDS.join('|')}):(asc|desc)$`, 'i'), {
    message: 'sort inválido'
  })
  sort?: string

  @ApiPropertyOptional({
    enum: ProductStatus,
    isArray: true,
    description: 'Um ou mais status (separados por vírgula).'
  })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsEnum(ProductStatus, { each: true })
  status?: ProductStatus[]

  @ApiPropertyOptional({ type: [String], description: 'Ids de modelos.' })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsUUID('all', { each: true })
  modelId?: UUID[]

  @ApiPropertyOptional({ type: [String], description: 'Ids de categorias.' })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsUUID('all', { each: true })
  categoryId?: UUID[]

  @ApiPropertyOptional({ type: [String], description: 'Ids de fornecedores.' })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsUUID('all', { each: true })
  supplierId?: UUID[]

  @ApiPropertyOptional({
    type: 'number',
    description: 'Preço de venda mínimo.'
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minPrice?: number

  @ApiPropertyOptional({
    type: 'number',
    description: 'Preço de venda máximo.'
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxPrice?: number

  @ApiPropertyOptional({
    type: 'string',
    format: 'date-time',
    description: 'Chegada do lote a partir de.'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  arrivedFrom?: Date

  @ApiPropertyOptional({
    type: 'string',
    format: 'date-time',
    description: 'Chegada do lote até.'
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  arrivedTo?: Date
}
