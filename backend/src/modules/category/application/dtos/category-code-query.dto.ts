import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmpty, IsString, MaxLength } from 'class-validator'

export class CategoryCodeQueryDto {
  @ApiProperty({ description: 'Category name', example: 'Braceletes' })
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome da categoria.' })
  @MaxLength(80)
  name: string
}
