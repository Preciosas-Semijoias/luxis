import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsNotEmpty, IsOptional, IsUUID } from 'class-validator'
import { UUID } from 'crypto'

export class TransferCustomerDto {
  @ApiProperty({
    description: 'The ID of the from reseller',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: true
  })
  @IsUUID()
  @IsNotEmpty()
  fromResellerId: UUID

  @ApiProperty({
    description: 'The ID of the to reseller',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: true
  })
  @IsUUID()
  @IsNotEmpty()
  toResellerId: UUID

  @ApiPropertyOptional({
    description:
      'Quando true, a cliente é COPIADA para a carteira de destino e permanece na carteira de origem (a carteira é N:N). Quando false ou ausente, a cliente é MOVIDA: sai da origem e entra no destino.',
    type: Boolean,
    default: false,
    example: false
  })
  @IsOptional()
  @IsBoolean()
  keepInSource?: boolean
}
