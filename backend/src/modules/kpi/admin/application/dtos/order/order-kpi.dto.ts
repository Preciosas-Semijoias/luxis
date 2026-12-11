import { ApiProperty } from '@nestjs/swagger'

export class OrderKpiSummaryDto {
  @ApiProperty({ type: 'number', description: 'Pedidos criados no período.' })
  totalOrders: number

  @ApiProperty({ type: 'number', description: 'Pedidos com status CONFIRMED.' })
  soldOrders: number

  @ApiProperty({
    type: 'number',
    example: 12.5,
    description:
      'Pedidos CONFIRMED / pedidos recebidos, em % (0 se não houve pedidos).'
  })
  conversionPercent: number

  @ApiProperty({
    type: 'number',
    nullable: true,
    example: 5400,
    description:
      'Tempo médio, em segundos, entre a criação do pedido e a primeira mudança para CONTACTED (nulo se nenhum foi contatado).'
  })
  avgFirstContactSeconds: number | null

  @ApiProperty({
    type: 'number',
    description: 'Pedidos atendidos pela administração (sem revendedora).'
  })
  adminOrders: number

  @ApiProperty({
    type: 'number',
    example: 20,
    description: 'Parcela dos pedidos que caiu na administração, em %.'
  })
  adminPercent: number
}

export class OrdersByResellerDto {
  @ApiProperty({ type: String, format: 'uuid' })
  resellerId: string

  @ApiProperty({ type: String, example: 'Maria Silva' })
  resellerName: string

  @ApiProperty({ type: 'number', description: 'Pedidos recebidos no período.' })
  receivedOrders: number

  @ApiProperty({ type: 'number', description: 'Pedidos CONFIRMED.' })
  soldOrders: number

  @ApiProperty({
    type: 'number',
    example: 12.5,
    description: 'CONFIRMED / recebidos, em %.'
  })
  conversionPercent: number

  @ApiProperty({
    type: 'number',
    nullable: true,
    description: 'Tempo médio até o primeiro contato, em segundos.'
  })
  avgFirstContactSeconds: number | null
}
