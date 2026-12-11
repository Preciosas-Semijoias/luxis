import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength
} from 'class-validator'

/** Mesmo formato do slug do modelo: minúsculas sem acento, dígitos e hífens (máx. 80). */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const MAX_FAVORITE_SLUGS = 100

export class FavoriteSlugsDto {
  @ApiProperty({
    type: [String],
    description: 'Slugs dos favoritos, mais recentes primeiro (até 100)',
    maxItems: MAX_FAVORITE_SLUGS
  })
  slugs: string[]
}

export class MergeFavoritesDto {
  @ApiProperty({
    type: [String],
    maxItems: MAX_FAVORITE_SLUGS,
    description:
      'Lista local da visitante, mais recentes primeiro. Slug desconhecido é ignorado.'
  })
  @IsArray()
  @ArrayMaxSize(MAX_FAVORITE_SLUGS)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  @Matches(SLUG_PATTERN, { each: true })
  slugs: string[]

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'Identificador anônimo do aparelho: as linhas anônimas dele são apagadas ao juntar'
  })
  @IsOptional()
  @IsUUID('4')
  visitorId?: string
}

export class AnonymousFavoriteDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    description: 'UUID aleatório do aparelho (sem dado pessoal)'
  })
  @IsUUID('4')
  visitorId: string
}

/** Números agregados para a administração: nunca nomes nem listas. */
export class FavoritesSummaryDto {
  @ApiProperty({
    type: Number,
    description: 'Clientes logadas que favoritaram'
  })
  logged: number

  @ApiProperty({
    type: Number,
    description: 'Aparelhos anônimos que favoritaram (contagem por visitante)'
  })
  anonymous: number

  @ApiProperty({ type: Number, description: 'logged + anonymous' })
  total: number
}

export function toFavoritesSummary(count?: {
  logged: number
  anonymous: number
}): FavoritesSummaryDto {
  const logged = count?.logged ?? 0
  const anonymous = count?.anonymous ?? 0
  return { logged, anonymous, total: logged + anonymous }
}
