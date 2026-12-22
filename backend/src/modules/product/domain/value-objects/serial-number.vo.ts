import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'

// As siglas de 2 letras do formato antigo (1226A-AN-SOL-001) seguem válidas.
const PATTERN =
  /^([0-9]{4}[A-Z]{1,2})-(([A-Z0-9]{2,4})-([A-Z0-9]{2,5})-([0-9]{3,}))$/

/**
 * Tag da peça (`BRAC-TORCI-004`): o número de série sem o trecho do lote. No
 * formato antigo a numeração recomeçava a cada lote, então a peça segue
 * identificada pela série inteira.
 */
export function tagOf(serial: string): string {
  const match = PATTERN.exec(serial)
  return match && match[3].length > 2 ? match[2] : serial
}

/** Trechos do número de série, ou `null` se estiver fora do formato. */
export function serialParts(serial: string) {
  const match = PATTERN.exec(serial)
  return match
    ? { batchCode: match[1], categoryCode: match[3], modelCode: match[4] }
    : null
}

/** Mês, ano e letra do lote: `1226A`, …, `1226Z`, `1226AA`. */
export function batchCodeOf(date: Date, index: number): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yy = String(date.getFullYear()).slice(-2)
  const letter = (n: number) => String.fromCharCode(65 + n)
  const letters =
    index < 26
      ? letter(index)
      : letter(Math.floor(index / 26) - 1) + letter(index % 26)
  return `${mm}${yy}${letters}`
}

export class SerialNumber {
  @ApiProperty({
    description:
      'Serial number: batch code + tag (MMYYL-CATE-MODEL-NNN). The tag is everything after the batch code.',
    example: '1226B-BRAC-TORCI-004',
    type: String
  })
  private value: string
  constructor(value: string) {
    if (!SerialNumber.isValid(value)) {
      throw new BadRequestException(`Número de série inválido: ${value}.`)
    }
    this.value = value
  }

  static compose(
    batchCode: string,
    categoryCode: string,
    modelCode: string,
    sequence: number
  ): SerialNumber {
    const number = String(sequence).padStart(3, '0')
    return new SerialNumber(
      `${batchCode}-${categoryCode}-${modelCode}-${number}`
    )
  }

  getValue(): string {
    return this.value
  }

  static isValid(serial: string): boolean {
    return PATTERN.test(serial)
  }
}
