import { randomInt } from 'crypto'

// Sem i, l, o, 0 e 1: o código pode ser lido em voz alta ou digitado.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const LENGTH = 12

export const CATALOG_CODE_PATTERN = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`)

export function generateCatalogCode(): string {
  let code = ''
  for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return code
}
