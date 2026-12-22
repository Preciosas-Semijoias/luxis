import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'

export class SupplierName {
  @ApiProperty({
    description: 'The name of the supplier',
    example: 'Apple Inc.',
    type: String
  })
  public readonly value: string

  constructor(value: string) {
    if (value.length < 2 || value.length > 100) {
      throw new BadRequestException(
        'O nome do fornecedor deve ter de 2 a 100 caracteres.'
      )
    }
    this.value = value
  }

  getValue(): string {
    return this.value
  }
}
