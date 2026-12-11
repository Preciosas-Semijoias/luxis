import { BadRequestException } from '@nestjs/common'

/** E-mail: minúsculas, sem espaços nas pontas, formato básico. */
export class Email {
  private readonly value: string

  constructor(raw: string) {
    const v = String(raw ?? '')
      .trim()
      .toLowerCase()
    if (v.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(v)) {
      throw new BadRequestException('E-mail inválido')
    }
    this.value = v
  }

  getValue(): string {
    return this.value
  }
}
