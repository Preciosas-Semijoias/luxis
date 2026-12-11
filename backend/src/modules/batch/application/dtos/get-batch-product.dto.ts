import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

export class GetBatchProductDto extends Product {
  @ApiProperty({
    description: 'The name of the product model',
    example: 'iPhone 13',
    type: ModelName
  })
  modelName: ModelName

  @ApiProperty({
    description: 'The quantity of the product',
    example: 100,
    type: Number
  })
  quantity: number

  @ApiProperty({
    description:
      'Peça nascida de troca com o fornecedor: aparece na lista mas não entra em totalItems nem em totalCost (que são de compra)',
    example: false,
    type: Boolean
  })
  exchangeBorn: boolean

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2.350',
    description:
      'Peso próprio da peça em gramas. As rotas de lote são só de administração/suporte (ReadBatchPolicy); revendedora nunca recebe.'
  })
  measuredWeightG?: string | null
}
