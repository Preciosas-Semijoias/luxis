import { ApiProperty } from '@nestjs/swagger'

/** Configurações do site institucional (linha única). */
export class SiteSettings {
  @ApiProperty({
    description: 'WhatsApp da administradora (DDI 55 + DDD + número)',
    example: '5511987654321',
    type: String
  })
  public adminWhatsapp: string

  @ApiProperty({
    description: 'Raio de busca de revendedoras, em km',
    example: 30,
    type: Number
  })
  public radiusKm: number

  @ApiProperty({
    description: 'Faixa de empate entre revendedoras, em km',
    example: 1,
    type: Number
  })
  public tieBandKm: number

  @ApiProperty({
    description: 'URL do Instagram da marca',
    example: 'https://www.instagram.com/preciosastt_semijoias/',
    type: String
  })
  public instagramUrl: string

  @ApiProperty({
    description: 'Nome comercial exibido no site',
    example: 'Preciosas Semijoias',
    type: String
  })
  public businessName: string

  @ApiProperty({
    description: 'Última atualização',
    type: String,
    format: 'date-time'
  })
  public updatedAt: Date

  constructor(
    adminWhatsapp: string,
    radiusKm: number,
    tieBandKm: number,
    instagramUrl: string,
    businessName: string,
    updatedAt: Date
  ) {
    this.adminWhatsapp = adminWhatsapp
    this.radiusKm = radiusKm
    this.tieBandKm = tieBandKm
    this.instagramUrl = instagramUrl
    this.businessName = businessName
    this.updatedAt = updatedAt
  }
}
