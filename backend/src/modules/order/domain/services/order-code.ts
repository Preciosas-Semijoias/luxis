import { randomInt } from 'crypto'

/** Sem 0/O, 1/I e L: o código é lido e digitado por pessoas no WhatsApp. */
export const ORDER_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const ORDER_CODE_LENGTH = 6

/** Código curto do pedido; o sorteador é injetável para teste. */
export function generateOrderCode(
  random: (max: number) => number = (max) => randomInt(max)
): string {
  let code = ''
  for (let i = 0; i < ORDER_CODE_LENGTH; i++) {
    code += ORDER_CODE_ALPHABET[random(ORDER_CODE_ALPHABET.length)]
  }
  return code
}
