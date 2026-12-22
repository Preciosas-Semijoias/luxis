import {
  IsCurrency,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl
} from 'class-validator'
import { UUID } from 'crypto'
import { ApiProperty } from '@nestjs/swagger'

export class CreateProductModelDto {
  @ApiProperty({
    description: 'The name of the product model',
    example: 'Product Model Name',
    type: String,
    required: true
  })
  @IsString({ message: 'Nome do modelo deve ser texto.' })
  @IsNotEmpty({ message: 'Nome do modelo é obrigatório.' })
  name: string

  @ApiProperty({
    description: 'The ID of the category',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: true
  })
  @IsUUID()
  @IsNotEmpty()
  categoryId: UUID

  @ApiProperty({
    description: 'The suggested price of the product model',
    example: '100.00',
    type: String,
    required: true
  })
  @IsCurrency(
    { allow_negatives: false, require_decimal: true },
    { message: 'Preço sugerido deve usar decimal com ponto, como 149.90.' }
  )
  @IsNotEmpty({ message: 'Preço sugerido é obrigatório.' })
  suggestedPrice: string

  @ApiProperty({
    description: 'The description of the product model',
    example: 'Product Model Description',
    type: String,
    required: false
  })
  @IsString()
  @IsOptional()
  description?: string

  @ApiProperty({
    description: 'The photo URL of the product model (direct upload)',
    example: 'https://cdn.example.com/product-models/<uuid>.jpg',
    type: String,
    required: false
  })
  @IsUrl({ require_tld: false })
  @IsOptional()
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
  code?: string
}
