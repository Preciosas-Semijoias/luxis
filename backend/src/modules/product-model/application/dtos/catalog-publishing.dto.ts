import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

export class SetProductModelPublicationDto {
  @ApiProperty({
    description:
      'true publishes the model in the catalog, false unpublishes it',
    example: true,
    type: Boolean
  })
  @IsBoolean({ message: 'published deve ser verdadeiro ou falso.' })
  published: boolean

  @ApiProperty({
    description:
      'Schedules the publication: the model appears on the site from this instant (ISO 8601, must be in the future). Only with published=true; omit to publish now.',
    example: '2026-12-20T12:00:00.000Z',
    type: String,
    required: false
  })
  @IsOptional()
  @IsDateString({}, { message: 'publishAt deve ser uma data ISO válida.' })
  publishAt?: string
}

export class SetProductModelFeaturedDto {
  @ApiProperty({
    description: 'Whether the model is highlighted in the catalog',
    example: true,
    type: Boolean
  })
  @IsBoolean({ message: 'featured deve ser verdadeiro ou falso.' })
  featured: boolean
}

export class SetProductModelSortOrderDto {
  @ApiProperty({
    description: 'Manual ordering in the catalog (lower first)',
    example: 10,
    type: Number
  })
  @IsInt({ message: 'A ordem deve ser um número inteiro.' })
  @Min(0, { message: 'A ordem não pode ser negativa.' })
  @Max(1_000_000, { message: 'A ordem deve ser de até 1000000.' })
  sortOrder: number
}

export class SetProductModelSlugDto {
  @ApiProperty({
    description:
      'URL slug: lowercase letters without accents, digits and hyphens (max 80)',
    example: 'anel-solitario',
    type: String
  })
  @IsString({ message: 'Slug deve ser texto.' })
  @IsNotEmpty({ message: 'Slug é obrigatório.' })
  @MaxLength(80, { message: 'Slug deve ter no máximo 80 caracteres.' })
  slug: string
}

export class ProductModelImageInputDto {
  @ApiProperty({
    description: 'The URL of the image',
    example: 'https://cdn.example.com/product-models/<uuid>.jpg',
    type: String
  })
  @IsUrl({ require_tld: false }, { message: 'URL da imagem inválida.' })
  @MaxLength(2048, { message: 'URL da imagem muito longa.' })
  url: string

  @ApiProperty({
    description: 'Alternative text of the image (max 200 characters)',
    example: 'Anel solitário de ouro, vista frontal',
    type: String,
    required: false
  })
  @IsString()
  @MaxLength(200, {
    message: 'O texto alternativo deve ter no máximo 200 caracteres.'
  })
  @IsOptional()
  alt?: string

  @ApiProperty({
    description: 'Horizontal focus point of the 3:4 crop, in % (0-100)',
    example: 50,
    type: Number,
    required: false,
    default: 50
  })
  @IsInt({ message: 'O foco deve ser um número inteiro.' })
  @Min(0, { message: 'O foco deve estar entre 0 e 100.' })
  @Max(100, { message: 'O foco deve estar entre 0 e 100.' })
  @IsOptional()
  focusX?: number

  @ApiProperty({
    description: 'Vertical focus point of the 3:4 crop, in % (0-100)',
    example: 50,
    type: Number,
    required: false,
    default: 50
  })
  @IsInt({ message: 'O foco deve ser um número inteiro.' })
  @Min(0, { message: 'O foco deve estar entre 0 e 100.' })
  @Max(100, { message: 'O foco deve estar entre 0 e 100.' })
  @IsOptional()
  focusY?: number
}

export class ReplaceProductModelImagesDto {
  @ApiProperty({
    description:
      'Gallery in display order (replaces the current one); max 10 images',
    type: [ProductModelImageInputDto]
  })
  @IsArray({ message: 'images deve ser uma lista.' })
  @ArrayMaxSize(10, { message: 'A galeria aceita no máximo 10 imagens.' })
  @ValidateNested({ each: true })
  @Type(() => ProductModelImageInputDto)
  images: ProductModelImageInputDto[]
}

export class CreateImageUploadUrlDto {
  @ApiProperty({
    description: 'Content type of the image to upload',
    enum: ['image/jpeg', 'image/png', 'image/webp'],
    example: 'image/jpeg'
  })
  @IsIn(['image/jpeg', 'image/png', 'image/webp'], {
    message: 'Tipo de imagem inválido (use JPEG, PNG ou WebP).'
  })
  contentType: 'image/jpeg' | 'image/png' | 'image/webp'
}

export class ImageVariantUploadDto {
  @ApiProperty({ description: 'URL to POST the variant multipart form to' })
  url: string

  @ApiProperty({
    description: 'Form fields to send before the file field',
    type: 'object',
    additionalProperties: { type: 'string' }
  })
  fields: Record<string, string>

  @ApiProperty({
    description:
      'Variant object key (<folder>/<uuid>-medium.jpg or <folder>/<uuid>-thumb.jpg)'
  })
  key: string

  @ApiProperty({
    description:
      'Public URL of the variant (display only; derived by convention, never stored)'
  })
  publicUrl: string
}

export class ImageUploadUrlResponseDto {
  @ApiProperty({ description: 'URL to POST the multipart form to' })
  url: string

  @ApiProperty({
    description: 'Form fields to send before the file field',
    type: 'object',
    additionalProperties: { type: 'string' }
  })
  fields: Record<string, string>

  @ApiProperty({ description: 'Object key (product-models/<uuid>.<ext>)' })
  key: string

  @ApiProperty({ description: 'Public (CDN) URL of the image once uploaded' })
  publicUrl: string

  @ApiProperty({ description: 'Policy expiry as Unix seconds' })
  expiresAt: number

  @ApiProperty({
    description:
      'Pre-signed policy (same uuid) for the medium JPEG variant (image/jpeg, 1 B-1.5 MB, 300 s)',
    type: ImageVariantUploadDto
  })
  medium: ImageVariantUploadDto

  @ApiProperty({
    description:
      'Pre-signed policy (same uuid) for the JPEG thumbnail (image/jpeg, 1 B-512 KB, 300 s)',
    type: ImageVariantUploadDto
  })
  thumb: ImageVariantUploadDto
}
