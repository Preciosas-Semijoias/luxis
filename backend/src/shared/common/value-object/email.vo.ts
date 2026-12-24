import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'
import { isEmail } from 'class-validator'

export class Email {
  @ApiProperty({ description: 'The email address of the user', type: String })
  private readonly value: string
  constructor(value: string) {
    if (!this.validate(value))
      throw new BadRequestException(
        'E-mail inválido: use um endereço completo, como nome@dominio.com.'
      )
    this.value = value
  }

  private validate(email: string): boolean {
    return isEmail(email)
  }

  getValue(): string {
    return this.value
  }
}
