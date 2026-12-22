import { ApiProperty } from '@nestjs/swagger'
import { IsString, IsNotEmpty, Length } from 'class-validator'
import { IsBrazilianPhone } from '@/shared/common/validators/is-brazilian-phone.validator'

export class CreateCustomerDto {
  @ApiProperty({
    description: 'The name of the customer',
    example: 'John Doe',
    type: String,
    required: true
  })
  @IsString({ message: 'Nome deve ser texto.' })
  @Length(2, 80, { message: 'Nome deve ter entre 2 e 80 caracteres.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  name: string

  @ApiProperty({
    description: 'The phone number of the customer',
    example: '+5511999999999',
    type: String,
    required: true
  })
  @IsString({ message: 'Telefone deve ser texto.' })
  @IsBrazilianPhone()
  @IsNotEmpty({ message: 'Telefone é obrigatório.' })
  phone: string
}
