import { ApiProperty } from '@nestjs/swagger'
import { UUID } from 'crypto'

export class SupplierQualityDto {
  @ApiProperty() supplierId: UUID
  @ApiProperty() supplierName: string
  @ApiProperty({ description: 'Ocorrências não canceladas' })
  occurrences: number
  @ApiProperty() openCount: number
  @ApiProperty({ description: 'Abertas com primeiro envio há mais de 30 dias' })
  overdueCount: number
  @ApiProperty() rebathedCount: number
  @ApiProperty() exchangedCount: number
  @ApiProperty() refundedCount: number
  @ApiProperty() lostCount: number
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Média de dias entre o primeiro envio e o desfecho (fechadas com envio; perda direta sem remessa fica de fora)'
  })
  averageDaysToResolve: number | null
  @ApiProperty({ description: 'Custo total com o fornecedor (tabela fechada)' })
  totalCost: number
  @ApiProperty({
    description: 'Itens de lote com conferência (dentro ou fora do combinado)'
  })
  itemsConferred: number
  @ApiProperty({
    description: 'Itens conferidos que ficaram fora do combinado'
  })
  itemsOutOfSpec: number
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Desvio médio de peso (%), ponderado pelas peças contáveis, só itens conferidos; null sem conferência'
  })
  avgWeightDeviationPct: number | null
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Desvio médio de peso em módulo (%), ponderado pelas peças contáveis: +5% e -5% não se anulam; null sem conferência'
  })
  avgAbsWeightDeviationPct: number | null
}
