import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'

/**
 * Identificador de URL do modelo no catálogo: minúsculas, sem acento,
 * apenas `[a-z0-9-]`, sem hífens duplicados nem nas pontas, até 80 caracteres.
 */
export class Slug {
  static readonly MAX_LENGTH = 80
  private static readonly PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  private static readonly FALLBACK = 'modelo'

  @ApiProperty({
    description: 'URL slug of the product model',
    example: 'anel-solitario',
    type: String
  })
  private readonly value: string

  constructor(value: string) {
    if (
      typeof value !== 'string' ||
      value.length > Slug.MAX_LENGTH ||
      !Slug.PATTERN.test(value)
    ) {
      throw new BadRequestException(
        'Slug inválido: use apenas letras minúsculas sem acento, números e hífens (máximo de 80 caracteres).'
      )
    }
    this.value = value
  }

  /** Gera um slug a partir de um texto livre (ex.: o nome do modelo). */
  static fromText(text: string): Slug {
    const base = text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, Slug.MAX_LENGTH)
      .replace(/-+$/g, '')
    return new Slug(base || Slug.FALLBACK)
  }

  /** Acrescenta `-n` (resolução de colisão) sem estourar o limite. */
  withSuffix(n: number): Slug {
    const suffix = `-${n}`
    const base = this.value
      .slice(0, Slug.MAX_LENGTH - suffix.length)
      .replace(/-+$/g, '')
    return new Slug(`${base}${suffix}`)
  }

  getValue(): string {
    return this.value
  }

  /** Na API o slug sai como texto simples, não como `{ value }`. */
  toJSON(): string {
    return this.value
  }
}
