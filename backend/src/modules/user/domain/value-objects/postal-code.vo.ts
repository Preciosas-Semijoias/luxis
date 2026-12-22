import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'

export class PostalCode {
  @ApiProperty({
    description: 'The postal code in the format XXXXX-XXX',
    example: '01001000',
    type: String
  })
  private value: string
  constructor(value: string) {
    if (!this.validate(value))
      throw new BadRequestException(
        'CEP inválido: use 8 dígitos, como 01234567.'
      )
    this.value = value
  }

  private validate(postalCode: string): boolean {
    return /^\d{5}\d{3}$/.test(postalCode)
  }

  getValue(): string {
    return this.value
  }
}
