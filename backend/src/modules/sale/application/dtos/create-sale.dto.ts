import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDate,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsUUID,
  Max,
  Min
} from 'class-validator'
import { UUID } from 'crypto'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'

export class CreateSaleDto {
  @ApiProperty({
    description: 'The IDs of the products',
    example: [
      '123e4567-e89b-12d3-a456-426614174000',
      '123e4567-e89b-12d3-a456-426614174001'
    ],
    type: [String],
    required: true
  })
  @IsArray({ message: 'Produtos devem ser enviados como lista.' })
  @ArrayNotEmpty({ message: 'Selecione pelo menos um produto.' })
  @IsUUID('all', {
    each: true,
    message: 'Identificador de peça inválido.'
  })
  @ArrayUnique({ message: 'Há peças repetidas na lista.' })
  productIds: UUID[] = []

  @ApiProperty({
    description: 'The date of the sale',
    example: '2021-01-01',
    type: Date,
    required: true
  })
  @Type(() => Date)
  @IsDate({ message: 'Data da venda deve ser uma data válida.' })
  @IsNotEmpty({ message: 'Data da venda é obrigatória.' })
  saleDate: Date

  @ApiProperty({
    description: 'The payment method of the sale',
    enum: PaymentMethod,
    example: PaymentMethod.CREDIT,
    enumName: 'PaymentMethod',
    required: true
  })
  @IsEnum(PaymentMethod, { message: 'Forma de pagamento inválida.' })
  @IsNotEmpty({ message: 'Forma de pagamento é obrigatória.' })
  paymentMethod: PaymentMethod

  @ApiProperty({
    description: 'The number of installments of the sale',
    default: 1,
    type: Number,
    required: true
  })
  @Type(() => Number)
  @IsNumber({}, { message: 'Número de parcelas deve ser numérico.' })
  @IsPositive({ message: 'Número de parcelas deve ser maior que zero.' })
  @IsInt({ message: 'Número de parcelas deve ser inteiro.' })
  @Min(1, { message: 'Número de parcelas deve ser no mínimo 1.' })
  @Max(24, { message: 'Número de parcelas deve ser no máximo 24.' })
  numberInstallments: number = 1

  @ApiProperty({
    description: 'The interval of installments of the sale',
    default: 0,
    type: Number,
    required: true
  })
  @Type(() => Number)
  @IsNumber({}, { message: 'Intervalo de parcelas deve ser numérico.' })
  @IsInt({ message: 'Intervalo de parcelas deve ser inteiro.' })
  @Min(0, { message: 'Intervalo de parcelas deve ser no mínimo 0 dias.' })
  installmentsInterval: number = 0

  @ApiProperty({
    description: 'The ID of the consumer',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: true
  })
  @IsNotEmpty()
  @IsUUID()
  customerId: UUID
}
