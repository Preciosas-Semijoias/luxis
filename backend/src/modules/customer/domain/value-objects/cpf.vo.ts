import { BadRequestException } from '@nestjs/common'

/**
 * CPF: normalizado para 11 dígitos e validado pelos dígitos verificadores.
 * A mensagem de erro nunca repete o valor informado (CPF não vai para logs).
 */
export class Cpf {
  private readonly value: string

  constructor(raw: string) {
    const digits = Cpf.normalize(raw)
    if (!Cpf.checkDigits(digits)) {
      throw new BadRequestException('CPF inválido')
    }
    this.value = digits
  }

  static normalize(raw: string): string {
    return String(raw ?? '').replace(/\D/g, '')
  }

  static isValid(raw: string): boolean {
    return Cpf.checkDigits(Cpf.normalize(raw))
  }

  private static checkDigits(d: string): boolean {
    if (!/^\d{11}$/.test(d)) return false
    if (/^(\d)\1{10}$/.test(d)) return false
    const dv = (len: number) => {
      let sum = 0
      for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i)
      const r = (sum * 10) % 11
      return r === 10 ? 0 : r
    }
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
  }

  /** Só os dígitos (uso interno: hash/cifra). */
  getValue(): string {
    return this.value
  }

  /** `***.***.***-NN` (só os 2 últimos dígitos). */
  mask(): string {
    return `***.***.***-${this.value.slice(9)}`
  }
}
