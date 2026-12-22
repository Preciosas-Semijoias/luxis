import { ApiProperty } from '@nestjs/swagger'
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength
} from 'class-validator'
import { UUID } from 'crypto'

export class ModelCodeQueryDto {
  @ApiProperty({ description: 'Model name', example: 'Bracelete Torcido' })
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome do modelo.' })
  @MaxLength(80)
  name: string

  @ApiProperty({
    description: 'Category of the model (its codes are avoided)',
    format: 'uuid',
    type: String,
    required: false
  })
  @IsUUID()
  @IsOptional()
  categoryId?: UUID

  @ApiProperty({
    description: 'Name of a category that does not exist yet',
    type: String,
    required: false
  })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  categoryName?: string

  @ApiProperty({
    description: 'Comma-separated codes to avoid (models not saved yet)',
    example: 'TORCI,DOURA',
    type: String,
    required: false
  })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  taken?: string
}
