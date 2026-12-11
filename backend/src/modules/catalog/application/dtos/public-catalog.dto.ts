import { ApiProperty } from '@nestjs/swagger'

/**
 * DTOs públicos do catálogo. São a lista branca do que o site pode ver:
 * nunca serialize entidade nem linha de banco direto. Não há (e não deve
 * haver) id de produto, série, custo, quantidade, dono, lote ou fornecedor.
 */
export class PublicCatalogImageDto {
  @ApiProperty({
    type: String,
    example: 'https://cdn.example.com/product-models/a.jpg'
  })
  url: string

  @ApiProperty({ type: String, nullable: true, example: 'Brinco de pérola' })
  alt: string | null

  @ApiProperty({
    type: Number,
    minimum: 0,
    maximum: 100,
    example: 50,
    description: 'Ponto de foco horizontal do recorte 3:4, em % (0-100)'
  })
  focusX: number

  @ApiProperty({
    type: Number,
    minimum: 0,
    maximum: 100,
    example: 50,
    description: 'Ponto de foco vertical do recorte 3:4, em % (0-100)'
  })
  focusY: number
}

export class PublicCatalogCategoryDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string

  @ApiProperty({ type: String, example: 'Brincos' })
  name: string
}

export class PublicCatalogPromotionDto {
  @ApiProperty({
    type: String,
    description: 'Preço promocional (string decimal com 2 casas)',
    example: '160.00'
  })
  price: string

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Quando a promoção acaba'
  })
  endsAt: string

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Unidades que ainda restam na promoção (limite - consumidas - reservadas); null = sem limite. Pode ter atraso de até a revalidação do cache da vitrine'
  })
  remaining: number | null
}

export class PublicCatalogItemDto {
  @ApiProperty({ type: String, example: 'brinco-perola' })
  slug: string

  @ApiProperty({ type: String })
  name: string

  @ApiProperty({ type: String, nullable: true })
  description: string | null

  @ApiProperty({
    type: String,
    description:
      'Preço base sugerido como string decimal com 2 casas (o "de" quando há promoção)',
    example: '89.90'
  })
  price: string

  @ApiProperty({
    type: PublicCatalogPromotionDto,
    nullable: true,
    description: 'Promoção vigente do modelo, ou null'
  })
  promotion: PublicCatalogPromotionDto | null

  @ApiProperty({ type: PublicCatalogCategoryDto })
  category: PublicCatalogCategoryDto

  @ApiProperty({
    type: [PublicCatalogImageDto],
    description: 'Ordenadas; a primeira é a principal'
  })
  images: PublicCatalogImageDto[]

  @ApiProperty({
    type: Boolean,
    description:
      'Sempre true (o catálogo só lista o que há para vender); sem quantidade'
  })
  available: boolean

  @ApiProperty({ type: Boolean })
  featured: boolean
}

export class PublicCatalogPageDto {
  @ApiProperty({ type: [PublicCatalogItemDto] })
  items: PublicCatalogItemDto[]

  @ApiProperty({ type: Number })
  total: number

  @ApiProperty({ type: Number })
  page: number

  @ApiProperty({ type: Number })
  limit: number
}

export class PublicCatalogBySlugsDto {
  @ApiProperty({
    type: [PublicCatalogItemDto],
    description: 'Itens à venda, na ordem pedida'
  })
  items: PublicCatalogItemDto[]

  @ApiProperty({
    type: [String],
    description: 'Slugs pedidos que não estão (mais) à venda no catálogo'
  })
  missing: string[]

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Slug pedido que mudou -> slug atual da mesma peça (renomeada pelo admin ou unida a outra). A peça vem em `items` com o slug atual'
  })
  renamed: Record<string, string>
}

export class PublicRegionStockDto {
  @ApiProperty({
    type: Number,
    description:
      'Peças disponíveis deste modelo em revendedoras dentro do raio da cliente; 0 sem localização. Nunca traz nomes'
  })
  units: number
}
