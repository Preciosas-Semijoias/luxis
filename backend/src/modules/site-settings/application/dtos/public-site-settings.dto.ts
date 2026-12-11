import { ApiProperty } from '@nestjs/swagger'

/** Subconjunto público das configurações: nunca inclui raio nem faixa. */
export class PublicSiteSettingsDto {
  @ApiProperty({
    description: 'WhatsApp da administradora (DDI 55 + DDD + número)',
    example: '5511987654321',
    type: String
  })
  adminWhatsapp: string

  @ApiProperty({
    description: 'URL do Instagram da marca',
    example: 'https://www.instagram.com/preciosastt_semijoias/',
    type: String
  })
  instagramUrl: string

  @ApiProperty({
    description: 'Nome comercial exibido no site',
    example: 'Preciosas Semijoias',
    type: String
  })
  businessName: string
}
