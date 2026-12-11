import { ApiProperty } from '@nestjs/swagger'

/** Uma linha por preço de venda distinto das peças do modelo. Nunca traz custo. */
export class ModelPriceLineDto {
  @ApiProperty({ type: Number, example: 120 })
  salePrice: number

  @ApiProperty({ type: Number, description: 'Peças com este preço' })
  quantity: number

  @ApiProperty({
    type: [String],
    description: 'Lotes de origem (8 primeiros caracteres do id)'
  })
  batchCodes: string[]

  @ApiProperty({ type: [String], description: 'Fornecedores de origem' })
  suppliers: string[]

  @ApiProperty({ type: String, format: 'date-time' })
  lastArrivalAt: string
}

export class ModelPricesDto {
  @ApiProperty({ type: String, format: 'uuid' })
  modelId: string

  @ApiProperty({
    type: Number,
    description: 'Peças em estoque (IN_STOCK ou ASSIGNED)'
  })
  inStockCount: number

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Menor preço entre as peças em estoque (sem estoque, entre todas)'
  })
  minPrice: number | null

  @ApiProperty({ type: Number, nullable: true })
  maxPrice: number | null

  @ApiProperty({ type: [ModelPriceLineDto] })
  prices: ModelPriceLineDto[]
}
