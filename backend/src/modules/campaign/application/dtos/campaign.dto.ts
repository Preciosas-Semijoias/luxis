import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator'
import {
  CampaignStatus,
  HeaderMode,
  HeroSide
} from '@/modules/campaign/domain/campaign.types'
import { PALETTE_KEYS } from '@/modules/campaign/domain/palettes'

export const CAMPAIGN_NAME_MAX = 120
export const CAMPAIGN_TEXT_MAX = 160
export const CAMPAIGN_HOME_TEXT_MAX = 1000
export const IMAGE_URL_MAX = 2048

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value

const NO_HTML = /^[^<>]*$/
const NO_HTML_MSG = 'O texto não pode conter < ou >.'

export class CreateCampaignDto {
  @ApiProperty({ type: String, maxLength: CAMPAIGN_NAME_MAX })
  @Transform(trim)
  @IsString({ message: 'O nome é obrigatório.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @MaxLength(CAMPAIGN_NAME_MAX, {
    message: `O nome pode ter no máximo ${CAMPAIGN_NAME_MAX} caracteres.`
  })
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  name: string

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt: Date

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt: Date

  @ApiProperty({
    enum: PALETTE_KEYS,
    description: 'Chave do catálogo fechado de paletas'
  })
  @IsIn(PALETTE_KEYS, { message: 'Paleta inválida.' })
  palette: string

  @ApiProperty({ enum: HeaderMode })
  @IsEnum(HeaderMode, { message: 'Modo de cabeçalho inválido.' })
  headerMode: HeaderMode

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CAMPAIGN_TEXT_MAX
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CAMPAIGN_TEXT_MAX)
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  title?: string | null

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CAMPAIGN_TEXT_MAX
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CAMPAIGN_TEXT_MAX)
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  subtitle?: string | null

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 40 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  buttonLabel?: string | null

  @ApiPropertyOptional({
    enum: HeroSide,
    nullable: true,
    description: 'Só no modo HERO'
  })
  @IsOptional()
  @IsEnum(HeroSide, { message: 'Lado do hero inválido.' })
  heroSide?: HeroSide | null

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(IMAGE_URL_MAX)
  desktopImageUrl?: string | null

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100, default: 50 })
  @IsOptional()
  @IsInt({ message: 'O foco deve ser um número de 0 a 100.' })
  @Min(0, { message: 'O foco deve ser de 0 a 100.' })
  @Max(100, { message: 'O foco deve ser de 0 a 100.' })
  desktopFocusX?: number

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100, default: 50 })
  @IsOptional()
  @IsInt({ message: 'O foco deve ser um número de 0 a 100.' })
  @Min(0, { message: 'O foco deve ser de 0 a 100.' })
  @Max(100, { message: 'O foco deve ser de 0 a 100.' })
  desktopFocusY?: number

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(IMAGE_URL_MAX)
  mobileImageUrl?: string | null

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100, default: 50 })
  @IsOptional()
  @IsInt({ message: 'O foco deve ser um número de 0 a 100.' })
  @Min(0, { message: 'O foco deve ser de 0 a 100.' })
  @Max(100, { message: 'O foco deve ser de 0 a 100.' })
  mobileFocusX?: number

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100, default: 50 })
  @IsOptional()
  @IsInt({ message: 'O foco deve ser um número de 0 a 100.' })
  @Min(0, { message: 'O foco deve ser de 0 a 100.' })
  @Max(100, { message: 'O foco deve ser de 0 a 100.' })
  mobileFocusY?: number

  @ApiPropertyOptional({
    type: Number,
    minimum: 120,
    maximum: 900,
    default: 420,
    description:
      'Altura máxima (px) da imagem do cabeçalho no site; ela aparece inteira, sem recorte'
  })
  @IsOptional()
  @IsInt({ message: 'A altura deve ser um número inteiro de 120 a 900.' })
  @Min(120, { message: 'A altura deve ser de 120 a 900.' })
  @Max(900, { message: 'A altura deve ser de 120 a 900.' })
  desktopHeight?: number

  @ApiPropertyOptional({
    type: Number,
    minimum: 120,
    maximum: 900,
    default: 360,
    description:
      'Altura máxima (px) da imagem do cabeçalho no site; ela aparece inteira, sem recorte'
  })
  @IsOptional()
  @IsInt({ message: 'A altura deve ser um número inteiro de 120 a 900.' })
  @Min(120, { message: 'A altura deve ser de 120 a 900.' })
  @Max(900, { message: 'A altura deve ser de 120 a 900.' })
  mobileHeight?: number

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CAMPAIGN_TEXT_MAX
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CAMPAIGN_TEXT_MAX)
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  homeTitle?: string | null

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CAMPAIGN_HOME_TEXT_MAX
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CAMPAIGN_HOME_TEXT_MAX)
  @Matches(NO_HTML, { message: NO_HTML_MSG })
  homeText?: string | null

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(IMAGE_URL_MAX)
  homeDesktopImageUrl?: string | null

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(IMAGE_URL_MAX)
  homeMobileImageUrl?: string | null
}

export const OFFER_KINDS = ['promotion', 'cart-rule'] as const

export class OfferSelectorDto {
  @ApiProperty({ enum: OFFER_KINDS })
  @IsIn(OFFER_KINDS, { message: 'Tipo de oferta inválido.' })
  kind: 'promotion' | 'cart-rule'

  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID(undefined, { message: 'O id da oferta é inválido.' })
  id: string
}

export class WindowPreviewDto {
  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de início inválida.' })
  startsAt: Date

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate({ message: 'Data de término inválida.' })
  endsAt: Date
}

/**
 * Edição parcial: o que não vier fica como está; `null` limpa o campo opcional.
 * Ao mudar a janela: encurtar reescreve as ofertas ligadas que passariam
 * (menos as de `unlinkOffers`, que saem do vínculo e mantêm as datas); estender
 * reescreve só as de `extendOffers`.
 */
export class UpdateCampaignDto extends PartialType(CreateCampaignDto) {
  @ApiPropertyOptional({ type: [OfferSelectorDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => OfferSelectorDto)
  extendOffers?: OfferSelectorDto[]

  @ApiPropertyOptional({ type: [OfferSelectorDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => OfferSelectorDto)
  unlinkOffers?: OfferSelectorDto[]
}

export class CampaignPageQueryDto {
  @ApiPropertyOptional({ enum: CampaignStatus })
  @IsOptional()
  @IsEnum(CampaignStatus, { message: 'Situação inválida.' })
  status?: CampaignStatus

  @ApiPropertyOptional({ type: Boolean, description: 'true = só arquivadas' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  archived?: boolean

  @ApiPropertyOptional({ description: 'Texto no nome da campanha' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CAMPAIGN_NAME_MAX)
  q?: string

  @ApiPropertyOptional({ type: Number, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number

  @ApiPropertyOptional({ type: Number, default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number
}

export class CampaignDto {
  @ApiProperty({ type: String, format: 'uuid' }) id: string
  @ApiProperty({ type: String }) slug: string
  @ApiProperty({ type: String }) name: string
  @ApiProperty({ type: String, format: 'date-time' }) startsAt: Date
  @ApiProperty({ type: String, format: 'date-time' }) endsAt: Date
  @ApiProperty({ enum: CampaignStatus }) status: CampaignStatus
  @ApiProperty({ type: Boolean }) archived: boolean
  @ApiProperty({ type: String }) palette: string
  @ApiProperty({ enum: HeaderMode }) headerMode: HeaderMode
  @ApiProperty({ type: String, nullable: true }) title: string | null
  @ApiProperty({ type: String, nullable: true }) subtitle: string | null
  @ApiProperty({ type: String, nullable: true }) buttonLabel: string | null
  @ApiProperty({ enum: HeroSide, nullable: true }) heroSide: HeroSide | null
  @ApiProperty({ type: String, nullable: true }) desktopImageUrl: string | null
  @ApiProperty({ type: Number }) desktopFocusX: number
  @ApiProperty({ type: Number }) desktopFocusY: number
  @ApiProperty({ type: String, nullable: true }) mobileImageUrl: string | null
  @ApiProperty({ type: Number }) mobileFocusX: number
  @ApiProperty({ type: Number }) mobileFocusY: number
  @ApiProperty({ type: Number }) desktopHeight: number
  @ApiProperty({ type: Number }) mobileHeight: number
  @ApiProperty({ type: String, nullable: true }) homeTitle: string | null
  @ApiProperty({ type: String, nullable: true }) homeText: string | null
  @ApiProperty({ type: String, nullable: true }) homeDesktopImageUrl:
    | string
    | null
  @ApiProperty({ type: String, nullable: true }) homeMobileImageUrl:
    | string
    | null
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date
}

export class CampaignPageDto {
  @ApiProperty({ type: [CampaignDto] }) items: CampaignDto[]
  @ApiProperty({ type: Number }) total: number
  @ApiProperty({ type: Number }) page: number
  @ApiProperty({ type: Number }) limit: number
}

/** Rascunho de duplicação: nada é gravado; datas vazias para o formulário. */
export class CampaignDraftDto {
  @ApiProperty({ type: String }) name: string
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt: Date | null
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endsAt: Date | null
  @ApiProperty({ type: String }) palette: string
  @ApiProperty({ enum: HeaderMode }) headerMode: HeaderMode
  @ApiProperty({ type: String, nullable: true }) title: string | null
  @ApiProperty({ type: String, nullable: true }) subtitle: string | null
  @ApiProperty({ type: String, nullable: true }) buttonLabel: string | null
  @ApiProperty({ enum: HeroSide, nullable: true }) heroSide: HeroSide | null
  @ApiProperty({ type: String, nullable: true }) desktopImageUrl: string | null
  @ApiProperty({ type: Number }) desktopFocusX: number
  @ApiProperty({ type: Number }) desktopFocusY: number
  @ApiProperty({ type: String, nullable: true }) mobileImageUrl: string | null
  @ApiProperty({ type: Number }) mobileFocusX: number
  @ApiProperty({ type: Number }) mobileFocusY: number
  @ApiProperty({ type: Number }) desktopHeight: number
  @ApiProperty({ type: Number }) mobileHeight: number
  @ApiProperty({ type: String, nullable: true }) homeTitle: string | null
  @ApiProperty({ type: String, nullable: true }) homeText: string | null
  @ApiProperty({ type: String, nullable: true }) homeDesktopImageUrl:
    | string
    | null
  @ApiProperty({ type: String, nullable: true }) homeMobileImageUrl:
    | string
    | null
}

export class PaletteDto {
  @ApiProperty({ type: String }) key: string
  @ApiProperty({ type: String }) label: string
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  tokens: Record<string, string>
}

export class CampaignOfferRefDto {
  @ApiProperty({ enum: OFFER_KINDS }) kind: 'promotion' | 'cart-rule'
  @ApiProperty({ type: String, format: 'uuid' }) id: string
  @ApiProperty({ type: String }) name: string
  @ApiProperty({ type: String, format: 'date-time' }) startsAt: Date
  @ApiProperty({ type: String, format: 'date-time' }) endsAt: Date
}

export class CampaignConflictDto {
  @ApiProperty({ type: String, format: 'uuid' }) id: string
  @ApiProperty({ type: String }) name: string
}

export class CampaignWindowPreviewDto {
  @ApiProperty({
    type: [CampaignOfferRefDto],
    description: 'Encerram junto: passariam da nova janela e serão recortadas'
  })
  shorten: CampaignOfferRefDto[]
  @ApiProperty({
    type: [CampaignOfferRefDto],
    description:
      'Terminavam/começavam junto com a campanha e podem acompanhar a nova data'
  })
  extendable: CampaignOfferRefDto[]
  @ApiProperty({
    type: [CampaignOfferRefDto],
    description:
      'Ficariam inteiramente fora da nova janela: saem do vínculo (datas mantidas)'
  })
  outside: CampaignOfferRefDto[]
  @ApiProperty({ type: CampaignConflictDto, nullable: true })
  conflict: CampaignConflictDto | null
}

export class PublicCampaignImageDto {
  @ApiProperty({ type: String }) url: string
  @ApiProperty({ type: Number, description: 'Ponto de foco horizontal, 0-100' })
  focusX: number
  @ApiProperty({ type: Number, description: 'Ponto de foco vertical, 0-100' })
  focusY: number
  @ApiProperty({
    type: Number,
    description:
      'Altura máxima (px) da imagem neste aparelho; ela aparece inteira, sem recorte'
  })
  height: number
}

export class PublicCampaignHomeDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Vazio = a home mantém o título padrão'
  })
  title: string | null
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Vazio = a home mantém o texto padrão'
  })
  text: string | null
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Imagem própria da home (desktop); nunca a do cabeçalho'
  })
  desktopImage: string | null
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Imagem própria da home (celular); nunca a do cabeçalho'
  })
  mobileImage: string | null
}

/** Campanha ativa como o site a vê: só dados públicos, tema já resolvido. */
export class PublicCampaignDto {
  @ApiProperty({ type: String }) slug: string
  @ApiProperty({ type: String }) name: string
  @ApiProperty({ enum: HeaderMode }) headerMode: HeaderMode
  @ApiProperty({ enum: HeroSide, nullable: true }) heroSide: HeroSide | null
  @ApiProperty({ type: String, nullable: true }) title: string | null
  @ApiProperty({ type: String, nullable: true }) subtitle: string | null
  @ApiProperty({ type: String, nullable: true }) buttonLabel: string | null
  @ApiProperty({ type: PublicCampaignImageDto, nullable: true })
  desktopImage: PublicCampaignImageDto | null
  @ApiProperty({ type: PublicCampaignImageDto, nullable: true })
  mobileImage: PublicCampaignImageDto | null
  @ApiProperty({ type: PublicCampaignHomeDto }) home: PublicCampaignHomeDto
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Variáveis de cor (`--color-*` => `#rrggbb`) resolvidas pelo backend a partir do catálogo fechado de paletas'
  })
  theme: Record<string, string>
  @ApiProperty({ type: String, format: 'date-time' }) endsAt: Date
}
