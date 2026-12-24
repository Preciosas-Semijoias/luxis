import {
  IsString,
  IsEmail,
  Length,
  IsEnum,
  IsNumber,
  MaxLength,
  IsOptional,
  IsNotEmpty
} from 'class-validator'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Country } from '@/modules/user/domain/enums/country.enum'
import { ApiProperty } from '@nestjs/swagger'
import { IsBrazilianPhone } from '@/shared/common/validators/is-brazilian-phone.validator'

export class CreateUserDto {
  @ApiProperty({
    description: 'User name',
    minLength: 2,
    maxLength: 50,
    type: String,
    example: 'John Doe',
    required: true
  })
  @IsString({ message: 'Nome deve ser texto.' })
  @Length(2, 50, { message: 'Nome deve ter entre 2 e 50 caracteres.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  name: string

  @ApiProperty({
    description: 'User last name',
    minLength: 2,
    maxLength: 50,
    type: String,
    example: 'Jones',
    required: true
  })
  @IsString({ message: 'Sobrenome deve ser texto.' })
  @Length(2, 50, { message: 'Sobrenome deve ter entre 2 e 50 caracteres.' })
  @IsNotEmpty({ message: 'Sobrenome é obrigatório.' })
  surname: string

  @ApiProperty({
    description: 'User phone number',
    example: '+55(11)99999-9999',
    type: String,
    required: true
  })
  @MaxLength(30, { message: 'Telefone deve ter no máximo 30 caracteres.' })
  @IsString({ message: 'Telefone deve ser texto.' })
  @IsBrazilianPhone()
  @IsNotEmpty({ message: 'Telefone é obrigatório.' })
  phone: string

  @ApiProperty({
    description: 'User email',
    example: 'john.doe@example.com',
    type: String,
    required: true
  })
  @MaxLength(254, { message: 'Email deve ter no máximo 254 caracteres.' })
  @IsEmail({}, { message: 'Informe um email válido.' })
  @IsNotEmpty({ message: 'Email é obrigatório.' })
  email: string

  @ApiProperty({
    description: 'User password',
    minLength: 8,
    example: 'Password@123',
    type: String,
    required: true
  })
  @MaxLength(128, { message: 'Senha deve ter no máximo 128 caracteres.' })
  @IsString()
  @IsNotEmpty()
  password: string

  @ApiProperty({
    description: 'Street address',
    example: '123 Main St',
    type: String,
    required: true
  })
  @MaxLength(200, { message: 'Rua deve ter no máximo 200 caracteres.' })
  @IsString()
  @IsNotEmpty()
  street: string

  @ApiProperty({
    description: 'Address number',
    example: 123,
    type: Number,
    required: true
  })
  @IsNumber()
  @IsNotEmpty()
  number: number

  @ApiProperty({
    description: 'Address complement',
    required: false,
    example: 'Apt 101',
    type: String,
    nullable: true
  })
  @MaxLength(100, { message: 'Complemento deve ter no máximo 100 caracteres.' })
  @IsString()
  @IsOptional()
  complement?: string

  @ApiProperty({
    description: 'Neighborhood',
    example: 'Center',
    type: String,
    required: true
  })
  @MaxLength(100, { message: 'Bairro deve ter no máximo 100 caracteres.' })
  @IsString()
  @IsNotEmpty()
  neighborhood: string

  @ApiProperty({
    description: 'City',
    example: 'São Paulo',
    type: String,
    required: true
  })
  @MaxLength(100, { message: 'Cidade deve ter no máximo 100 caracteres.' })
  @IsString()
  @IsNotEmpty()
  city: string

  @ApiProperty({
    description: 'Federative unit',
    enum: FederativeUnit,
    example: FederativeUnit.SP,
    enumName: 'FederativeUnit',
    required: true
  })
  @IsEnum(FederativeUnit)
  @IsNotEmpty()
  federativeUnit: FederativeUnit

  @ApiProperty({
    description: 'Postal code',
    example: '01234567',
    type: String,
    required: true
  })
  @MaxLength(9, { message: 'CEP deve ter no máximo 9 caracteres.' })
  @IsString()
  @IsNotEmpty()
  postalCode: string

  @ApiProperty({
    description: 'Country',
    enum: Country,
    example: Country.BRAZIL,
    enumName: 'Country',
    required: true
  })
  @MaxLength(50, { message: 'País deve ter no máximo 50 caracteres.' })
  @IsString()
  @IsNotEmpty()
  country: Country
}
