import { ApiProperty } from '@nestjs/swagger'
import { IsBoolean } from 'class-validator'

export class UpdateOrdersOptInDto {
  @ApiProperty({
    description: 'Receber contatos de clientes do site',
    example: true,
    type: Boolean
  })
  @IsBoolean({ message: 'Informe verdadeiro ou falso.' })
  enabled: boolean
}

export class OrdersOptInResponseDto {
  @ApiProperty({ description: 'Estado atual do opt-in', type: Boolean })
  ordersOptIn: boolean

  @ApiProperty({
    description:
      'Falso quando a revendedora não tem coordenadas: enquanto faltarem, ela não recebe contatos (a administração pode ajustar a localização).',
    type: Boolean
  })
  hasLocation: boolean
}
