import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { UUID } from 'crypto'
import { ApiProperty } from '@nestjs/swagger'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { ProductModelImage } from '@/modules/product-model/domain/entities/product-model-image.entity'
import { BadRequestException } from '@nestjs/common'

export class ProductModel {
  @ApiProperty({
    description: 'The ID of the product model',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String
  })
  public readonly id: UUID

  @ApiProperty({
    description: 'The name of the product model',
    example: 'iPhone 13 Pro Max',
    type: ModelName
  })
  public name: ModelName

  @ApiProperty({
    description: 'The ID of the category',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String
  })
  public categoryId: UUID

  @ApiProperty({
    description: 'The suggested price of the product model',
    example: '999.99',
    type: Currency
  })
  public suggestedPrice: Currency

  @ApiProperty({
    description: 'The description of the product model',
    example: 'Latest iPhone model with advanced features',
    type: Description,
    required: false
  })
  public description?: Description

  @ApiProperty({
    description: 'The URL of the product model photo',
    example: 'https://example.com/iphone13.jpg',
    type: ImageURL,
    required: false
  })
  public photoUrl?: ImageURL

  @ApiProperty({
    description: 'The status of the product model',
    enum: ProductModelStatus,
    example: ProductModelStatus.ACTIVE
  })
  public status: ProductModelStatus

  @ApiProperty({
    description: 'URL slug used by the public catalog (stable once published)',
    example: 'anel-solitario',
    type: String,
    required: false
  })
  public slug?: Slug

  @ApiProperty({
    description:
      'When the model was published in the catalog (null = not published)',
    example: '2026-12-04T10:00:00.000Z',
    type: String,
    format: 'date-time',
    nullable: true
  })
  public publishedAt: Date | null

  @ApiProperty({
    description: 'Whether the model is highlighted in the catalog',
    example: false,
    type: Boolean
  })
  public isFeatured: boolean

  @ApiProperty({
    description: 'Manual ordering in the catalog (lower first)',
    example: 0,
    type: Number
  })
  public sortOrder: number

  @ApiProperty({
    description: 'Ordered image gallery (position 0 is the main photo)',
    type: [ProductModelImage]
  })
  public images: ProductModelImage[]

  @ApiProperty({
    description: 'Code used in tags and serial numbers (2 to 5 characters)',
    example: 'TORCI',
    type: String,
    required: false
  })
  public code?: string

  static readonly MAX_IMAGES = 10

  constructor(
    id: UUID,
    name: ModelName,
    categoryId: UUID,
    suggestedPrice: Currency,
    status: ProductModelStatus,
    description?: Description,
    photoUrl?: ImageURL,
    slug?: Slug,
    publishedAt: Date | null = null,
    isFeatured = false,
    sortOrder = 0,
    images: ProductModelImage[] = [],
    code?: string
  ) {
    this.id = id
    this.name = name
    this.categoryId = categoryId
    this.suggestedPrice = suggestedPrice
    this.description = description
    this.photoUrl = photoUrl
    this.status = status
    this.slug = slug
    this.publishedAt = publishedAt
    this.isFeatured = isFeatured
    this.sortOrder = sortOrder
    this.images = images
    this.code = code
  }

  get isPublished(): boolean {
    return this.publishedAt !== null
  }

  /**
   * Publica no catálogo a partir de `now` (data futura = agendado); exige ao
   * menos uma imagem (evita peça sem foto).
   */
  publish(now: Date): void {
    if (this.images.length === 0) {
      throw new BadRequestException(
        'Não é possível publicar um modelo sem imagem: adicione ao menos uma foto à galeria.'
      )
    }
    this.publishedAt = now
  }

  unpublish(): void {
    this.publishedAt = null
  }

  feature(): void {
    this.isFeatured = true
  }

  unfeature(): void {
    this.isFeatured = false
  }

  setSortOrder(sortOrder: number): void {
    if (!Number.isInteger(sortOrder)) {
      throw new BadRequestException('A ordem deve ser um número inteiro.')
    }
    this.sortOrder = sortOrder
  }

  setSlug(slug: Slug): void {
    this.slug = slug
  }

  /**
   * Substitui a galeria na ordem dada (posições 0..n-1) e sincroniza
   * `photoUrl` com a imagem de posição 0. Galeria vazia mantém `photoUrl`.
   */
  setImages(
    images: {
      url: string
      alt?: string | null
      focusX?: number
      focusY?: number
    }[]
  ): void {
    if (images.length > ProductModel.MAX_IMAGES) {
      throw new BadRequestException(
        `A galeria aceita no máximo ${ProductModel.MAX_IMAGES} imagens.`
      )
    }
    if (images.length === 0 && this.isPublished) {
      throw new BadRequestException(
        'Um modelo publicado precisa ter ao menos uma imagem: despublique antes de esvaziar a galeria.'
      )
    }
    this.images = images.map((i, position) => {
      const current = this.images.find((c) => c.url === i.url)
      return new ProductModelImage(
        i.url,
        position,
        i.alt,
        current?.id,
        i.focusX,
        i.focusY
      )
    })
    if (this.images.length > 0) this.photoUrl = new ImageURL(this.images[0].url)
  }
}
