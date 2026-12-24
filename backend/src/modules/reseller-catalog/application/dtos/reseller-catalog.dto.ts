import { ApiProperty } from '@nestjs/swagger'

export class CatalogLinkResponseDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'abcdefgh2345',
    description: 'Código do link `/r/<código>`; null quando desativado.'
  })
  code: string | null
}

export class PublicResellerCatalogDto {
  @ApiProperty({
    type: String,
    example: 'Ana',
    description: 'Primeiro nome da revendedora'
  })
  resellerName: string
}
