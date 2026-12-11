import { ApiProperty } from '@nestjs/swagger'
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min
} from 'class-validator'

/** https obrigatório e host instagram.com (com ou sem www). */
export const INSTAGRAM_URL_PATTERN =
  /^https:\/\/(www\.)?instagram\.com(\/[^\s]*)?$/

export class UpdateSiteSettingsDto {
  @ApiProperty({
    description: 'WhatsApp da administradora: só dígitos, 12 a 13 (DDI 55)',
    example: '5511987654321',
    required: false
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{12,13}$/, {
    message: 'adminWhatsapp must contain 12 to 13 digits (55 + DDD + number)'
  })
  adminWhatsapp?: string

  @ApiProperty({
    description: 'URL https do Instagram',
    example: 'https://www.instagram.com/preciosastt_semijoias/',
    required: false
  })
  @IsOptional()
  @IsString()
  @Matches(INSTAGRAM_URL_PATTERN, {
    message: 'instagramUrl must be an https URL on instagram.com'
  })
  instagramUrl?: string

  @ApiProperty({
    description: 'Nome comercial (2 a 80 caracteres)',
    example: 'Preciosas Semijoias',
    required: false
  })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  businessName?: string

  @ApiProperty({
    description: 'Raio de busca em km (1 a 500)',
    example: 30,
    required: false
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  radiusKm?: number

  @ApiProperty({
    description: 'Faixa de empate em km (0 a 50)',
    example: 1,
    required: false
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  tieBandKm?: number
}
