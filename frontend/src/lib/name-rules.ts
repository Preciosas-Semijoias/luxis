import { onlyPhoneChars } from '@/lib/form-guidance'

// Espelhos do servidor: category-name.vo.ts, model-name.vo.ts e user/…/name.vo.ts.
const CATEGORY_NAME = /^([\p{Lu}][\p{Ll}]+)(\s[\p{Lu}][\p{Ll}]+)*$/u
const MODEL_NAME = /^[\p{L}\d]+(-[\p{L}\d]+)*( [\p{L}\d]+(-[\p{L}\d]+)*)*$/u
const PERSON_NAME =
  /^([A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ][a-záàâãéèêíïóôõöúçñ']+|de|da|do|dos|das|e)([- ]([A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ][a-záàâãéèêíïóôõöúçñ']+|de|da|do|dos|das|e))*$/
/** Mensagem dos formulários de cadastro e perfil (só em português, como eles). */
export const personNameMessage =
  'Use só letras, com pelo menos 2 em cada palavra (sem abreviar).'
const PARTICLES = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])

const collapse = (value: string) => value.trim().replace(/\s+/g, ' ')
const capitalize = (word: string) =>
  word.charAt(0).toLocaleUpperCase('pt-BR') +
  word.slice(1).toLocaleLowerCase('pt-BR')

export const isCategoryName = (value: string) => CATEGORY_NAME.test(value)
export const isModelName = (value: string) => MODEL_NAME.test(value)
export const isPersonName = (value: string) => PERSON_NAME.test(value)

/** O modelo mantém as maiúsculas digitadas; só saem os espaços sobrando. */
export const toModelName = collapse

/** "colares longos" → "Colares Longos" (o servidor exige a inicial maiúscula em cada palavra). */
export function toCategoryName(value: string): string {
  return collapse(value).split(' ').map(capitalize).join(' ')
}

/** "maria de souza" → "Maria de Souza"; nome já aceito fica como está. */
export function toPersonName(value: string): string {
  const name = collapse(value)
  if (isPersonName(name)) return name
  return name.replace(/[^\s-]+/g, (word) => {
    const lower = word.toLocaleLowerCase('pt-BR')
    return PARTICLES.has(lower) ? lower : capitalize(word)
  })
}

/** Cliente nova a partir do texto buscado: a busca aceita nome ou telefone. */
export function customerFromSearch(search: string): {
  name: string
  phone: string
} {
  const text = search.trim()
  return /^[\d\s()+-]*\d[\d\s()+-]*$/.test(text)
    ? { name: '', phone: onlyPhoneChars(text) }
    : { name: toPersonName(text), phone: '' }
}
