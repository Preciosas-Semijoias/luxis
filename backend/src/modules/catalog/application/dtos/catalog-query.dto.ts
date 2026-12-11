import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min
} from 'class-validator'

export const CATALOG_MAX_LIMIT = 48
export const CATALOG_DEFAULT_LIMIT = 12
export const CATALOG_MAX_QUERY_LENGTH = 80

/** Parâmetros da listagem pública do catálogo (query string). */
export class CatalogQueryDto {
  @ApiPropertyOptional({
    description: 'Id da categoria (as categorias não têm slug)',
    format: 'uuid',
    type: String
  })
  @IsOptional()
  @IsUUID()
  category?: string

  @ApiPropertyOptional({
    description:
      'Slug de uma campanha ativa: só peças com promoção vigente ligada a ela (alvo por peça, categoria ou catálogo todo). Slug desconhecido ou campanha fora da janela = lista vazia',
    maxLength: CATALOG_MAX_QUERY_LENGTH,
    type: String
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_MAX_QUERY_LENGTH)
  campaign?: string

  @ApiPropertyOptional({
    description: 'Busca por nome ou descrição (máx. 80 caracteres)',
    maxLength: CATALOG_MAX_QUERY_LENGTH,
    type: String
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_MAX_QUERY_LENGTH)
  q?: string

  @ApiPropertyOptional({ minimum: 1, default: 1, type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1

  @ApiPropertyOptional({
    minimum: 1,
    maximum: CATALOG_MAX_LIMIT,
    default: CATALOG_DEFAULT_LIMIT,
    type: Number
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CATALOG_MAX_LIMIT)
  limit: number = CATALOG_DEFAULT_LIMIT
}

/** Parâmetros da rota de destaques. */
export class FeaturedQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: CATALOG_MAX_LIMIT,
    default: 8,
    type: Number
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CATALOG_MAX_LIMIT)
  limit: number = 8
}

export const BY_SLUGS_MAX = 100

/** `GET /public/v1/catalog/by-slugs?slugs=a,b,c` (até 100, separados por vírgula). */
export class BySlugsQueryDto {
  @ApiProperty({
    description: 'Slugs separados por vírgula (até 100)',
    type: String,
    example: 'brinco-perola,colar-ouro'
  })
  @IsString()
  @MaxLength(BY_SLUGS_MAX * 81)
  slugs: string
}
