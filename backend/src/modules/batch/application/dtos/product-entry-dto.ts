import { ApiProperty } from '@nestjs/swagger'
import {
  IsUUID,
  IsOptional,
  IsPositive,
  IsCurrency,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min
} from 'class-validator'
import { Type } from 'class-transformer'
import { UUID } from 'crypto'

export class ProductEntryDto {
  @ApiProperty({
    description: 'The unique identifier of the product model',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: false
  })
  @IsUUID()
  @IsOptional()
  modelId?: UUID

  @ApiProperty({
    description: 'The name of the product model',
    example: 'Model Name',
    type: String,
    required: false
  })
  @IsOptional()
  @IsString()
  modelName?: string

  @ApiProperty({
    description: 'The unique identifier of the product category',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: false
  })
  @IsUUID()
  @IsOptional()
  categoryId?: UUID

  @ApiProperty({
    description: 'The quantity of the product',
    example: 10,
    type: Number,
    required: true
  })
  @Type(() => Number)
  @IsInt({ message: 'A quantidade deve ser um número inteiro.' })
  @IsPositive()
  @Min(1)
  @Max(1000, { message: 'A quantidade máxima por item é 1000.' })
  quantity: number

  @ApiProperty({
    description: 'The unit cost of the product',
    example: '100.00',
    type: String,
    required: true
  })
  @IsString()
  @IsNotEmpty()
  @IsCurrency({ allow_negatives: false, require_decimal: true })
  unitCost: string

  @ApiProperty({
    description: 'The sale price of the product',
    example: '120.00',
    type: String,
    required: true
  })
  @IsString()
  @IsNotEmpty()
  salePrice: string

  @ApiProperty({
    description: 'The URL of the product image',
    example: 'https://example.com/image.jpg',
    type: String,
    required: false
  })
  @IsOptional()
  @IsString()
  photoUrl?: string

  @ApiProperty({
    description:
      'Code used in tags and serial numbers (letters and digits); suggested from the name when omitted',
    example: 'TORCI',
    type: String,
    required: false
  })
  @IsString({ message: 'A sigla deve ser texto.' })
  @IsOptional()
  modelCode?: string
}
