import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength
} from 'class-validator'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { IsBrazilianPhone } from '@/shared/common/validators/is-brazilian-phone.validator'

/** Corpo do `PATCH /public/v1/me`. Todos os campos são opcionais, exceto na primeira chamada. */
export class MeUpdateDto {
  @ApiPropertyOptional({
    description: 'Nome (obrigatório na primeira chamada)',
    example: 'Maria Silva'
  })
  @IsOptional()
  @IsString({ message: 'Nome deve ser texto.' })
  @Length(2, 80, { message: 'Nome deve ter entre 2 e 80 caracteres.' })
  name?: string

  @ApiPropertyOptional({
    description: 'Telefone (obrigatório na primeira chamada)',
    example: '11987654321'
  })
  @IsOptional()
  @IsString({ message: 'Telefone deve ser texto.' })
  @IsBrazilianPhone()
  phone?: string

  @ApiPropertyOptional({
    description: 'CEP (8 dígitos, com ou sem hífen)',
    example: '01310-100'
  })
  @IsOptional()
  @IsString({ message: 'CEP deve ser texto.' })
  @Matches(/^\d{5}-?\d{3}$/, { message: 'CEP deve ter 8 dígitos.' })
  cep?: string

  @ApiPropertyOptional({
    description:
      'CPF. Só é aceito enquanto a conta não tem CPF; mudar depois exige o suporte.'
  })
  @IsOptional()
  @IsString({ message: 'CPF deve ser texto.' })
  @MaxLength(20, { message: 'CPF inválido.' })
  cpf?: string

  @ApiPropertyOptional({
    description:
      'Aceite dos termos e da política de privacidade (obrigatório na primeira chamada; não é desfeito aqui)'
  })
  @IsOptional()
  @IsBoolean({ message: 'Aceite dos termos deve ser verdadeiro ou falso.' })
  acceptTerms?: boolean

  @ApiPropertyOptional({
    description:
      'Versão do texto de termos/política que a cliente viu ao aceitar (obrigatória junto do primeiro `acceptTerms: true`)',
    example: '2026-12-rascunho'
  })
  @IsOptional()
  @IsString({ message: 'Versão do consentimento deve ser texto.' })
  @Matches(/^[A-Za-z0-9._-]{1,40}$/, {
    message: 'Versão do consentimento inválida.'
  })
  consentVersion?: string

  @ApiPropertyOptional({
    description: 'Consentimento de marketing (revogável a qualquer momento)'
  })
  @IsOptional()
  @IsBoolean({ message: 'Consentimento deve ser verdadeiro ou falso.' })
  marketingConsent?: boolean
}

/** Perfil da conta logada. Nunca carrega CPF, hash, coordenadas nem vínculo Cognito. */
export class MeProfileDto {
  @ApiProperty({ example: 'maria@exemplo.com' })
  email: string

  @ApiPropertyOptional({ example: 'Maria Silva' })
  name?: string

  @ApiPropertyOptional({ example: '11987654321' })
  phone?: string

  @ApiPropertyOptional({ example: '***.***.***-25' })
  cpfMask?: string

  @ApiPropertyOptional({ example: '01310100' })
  cep?: string

  @ApiProperty({ enum: CustomerStatus, example: CustomerStatus.ACTIVE })
  status: CustomerStatus

  @ApiPropertyOptional()
  marketingConsent?: boolean

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  termsAcceptedAt?: string | null

  @ApiProperty({
    description: 'Já existe perfil (linha de cliente) para a conta'
  })
  hasProfile: boolean
}

export class MeExportProfileDto {
  @ApiProperty() id: string
  @ApiProperty() email: string
  @ApiProperty() name: string
  @ApiProperty() phone: string
  @ApiPropertyOptional({
    description: 'CPF em claro: só aqui, só da própria cliente'
  })
  cpf?: string | null
  @ApiPropertyOptional() cpfMask?: string
  @ApiPropertyOptional() cep?: string
  @ApiProperty({ enum: CustomerStatus }) status: CustomerStatus
}

export class MeExportTermsDto {
  @ApiProperty() accepted: boolean
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Versão do texto aceito (vazia em aceites anteriores ao registro da versão)'
  })
  version?: string | null
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  acceptedAt?: string | null
}

export class MeExportMarketingDto {
  @ApiProperty() granted: boolean
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  updatedAt?: string | null
}

export class MeExportConsentsDto {
  @ApiProperty({ type: MeExportTermsDto }) terms: MeExportTermsDto
  @ApiProperty({ type: MeExportMarketingDto }) marketing: MeExportMarketingDto
}

export class MeExportLocationDto {
  @ApiProperty({ description: 'Latitude grosseira (≈ 1 km), derivada do CEP' })
  latitude: number
  @ApiProperty({ description: 'Longitude grosseira (≈ 1 km), derivada do CEP' })
  longitude: number
}

/** Exportação dos dados da própria cliente (LGPD, portabilidade/acesso). */
export class MeExportDto {
  @ApiProperty({ type: String, format: 'date-time' })
  exportedAt: string

  @ApiProperty({ type: MeExportProfileDto })
  profile: MeExportProfileDto

  @ApiProperty({ type: MeExportConsentsDto })
  consents: MeExportConsentsDto

  @ApiPropertyOptional({ type: MeExportLocationDto })
  approximateLocation?: MeExportLocationDto

  @ApiProperty({
    description:
      'Solicitações da cliente (preenchido quando existirem pedidos)',
    type: [Object]
  })
  orders: unknown[]

  @ApiProperty({
    description:
      'Slugs das peças favoritas da cliente (mais recentes primeiro)',
    type: [String]
  })
  favorites: string[]
}
