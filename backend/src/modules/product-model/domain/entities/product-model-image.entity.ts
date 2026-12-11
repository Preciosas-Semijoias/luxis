import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'

/** Imagem da galeria de um modelo; `position` 0 é a foto principal. */
export class ProductModelImage {
  static readonly MAX_ALT_LENGTH = 200
  static readonly DEFAULT_FOCUS = 50

  @ApiProperty({
    description: 'The ID of the image',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String,
    required: false
  })
  public readonly id?: string

  @ApiProperty({
    description: 'The URL of the image',
    example: 'https://example.com/iphone13.jpg',
    type: String
  })
  public readonly url: string

  @ApiProperty({
    description: 'Alternative text of the image',
    example: 'Anel solitário de ouro, vista frontal',
    type: String,
    required: false,
    nullable: true
  })
  public readonly alt: string | null

  @ApiProperty({
    description: 'Position in the gallery (0 is the main photo)',
    example: 0,
    type: Number
  })
  public readonly position: number

  @ApiProperty({
    description: 'Horizontal focus point of the 3:4 crop, in % (0-100)',
    example: 50,
    type: Number
  })
  public readonly focusX: number

  @ApiProperty({
    description: 'Vertical focus point of the 3:4 crop, in % (0-100)',
    example: 50,
    type: Number
  })
  public readonly focusY: number

  constructor(
    url: string,
    position: number,
    alt?: string | null,
    id?: string,
    focusX = ProductModelImage.DEFAULT_FOCUS,
    focusY = ProductModelImage.DEFAULT_FOCUS
  ) {
    // Reaproveita a validação de URL de imagem do modelo (protocolo/extensão).
    try {
      new ImageURL(url)
    } catch {
      throw new BadRequestException(`URL de imagem inválida: ${url}`)
    }
    if (alt && alt.length > ProductModelImage.MAX_ALT_LENGTH) {
      throw new BadRequestException(
        'O texto alternativo da imagem deve ter no máximo 200 caracteres.'
      )
    }
    for (const focus of [focusX, focusY]) {
      if (!Number.isInteger(focus) || focus < 0 || focus > 100) {
        throw new BadRequestException(
          'O ponto de foco deve ser um número inteiro de 0 a 100.'
        )
      }
    }
    this.id = id
    this.url = url
    this.alt = alt ? alt : null
    this.position = position
    this.focusX = focusX
    this.focusY = focusY
  }
}
