import { BadRequestException, ConflictException } from '@nestjs/common'

type CodeSize = { min: number; max: number }

// Com 2 letras a categoria se confundiria com a do formato antigo (`AN`).
export const CATEGORY_CODE_SIZE: CodeSize = { min: 3, max: 4 }
export const MODEL_CODE_SIZE: CodeSize = { min: 2, max: 5 }
const PARTICLES = new Set([
  'DE',
  'DA',
  'DO',
  'DAS',
  'DOS',
  'E',
  'COM',
  'SEM',
  'EM'
])

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()

const wordsOf = (name: string) =>
  plain(name)
    .split(/[^A-Z0-9]+/)
    .filter((word) => word && !PARTICLES.has(word))

/** "ANEIS" → "ANEL", "COLARES" → "COLAR", "BRINCOS" → "BRINCO". */
const singular = (word: string) =>
  word
    .replace(/OES$/, 'AO')
    .replace(/([AEOU])IS$/, '$1L')
    .replace(/([RZ])ES$/, '$1')
    .replace(/NS$/, 'M')
    .replace(/S$/, '')

/** Tamanho da primeira sílaba, de 2 a 3 letras: RU-bi, PRA-teado, ES-trela. */
const syllable = (word: string) =>
  Math.min(
    word.length,
    Math.max(2, Math.min(3, /^[^AEIOU]*[AEIOU]?/.exec(word)![0].length))
  )

function build(words: string[], size: number): string {
  if (words.length === 1) return words[0].slice(0, size)
  if (words.length === 2) {
    const [first, last] = words
    const tail = Math.min(syllable(last), size - syllable(first))
    const head = first.slice(0, size - tail)
    return head + last.slice(0, size - head.length)
  }
  const [first, second, third] = words
  const head = first.slice(0, syllable(first))
  const middle = second.slice(
    0,
    Math.min(syllable(second), size - head.length - 1)
  )
  return head + middle + third.slice(0, size - head.length - middle.length)
}

/** Primeira sigla livre: a natural, depois trocando o final, depois com número. */
function firstFree(
  words: string[],
  { min, max: size }: CodeSize,
  taken: Set<string>
): string {
  if (words.length === 0) {
    throw new BadRequestException('Informe um nome com letras ou números.')
  }
  const base = build(words, size)
  const stem = base.slice(0, Math.max(1, Math.min(base.length, size - 1)))
  const last = words[words.length - 1]
  const candidates = [
    base,
    ...[...last].reverse().map((letter) => stem + letter),
    ...Array.from({ length: 8 }, (_, i) => `${stem}${i + 2}`),
    ...Array.from(
      { length: 90 },
      (_, i) => `${base.slice(0, size - 2)}${i + 10}`
    )
  ]
  const free = candidates.find((code) => code.length >= min && !taken.has(code))
  if (!free) {
    throw new ConflictException(
      'Não há sigla livre parecida com este nome. Escolha uma sigla.'
    )
  }
  return free
}

export const categoryCodeFor = (name: string, taken: Set<string>): string =>
  firstFree(wordsOf(name), CATEGORY_CODE_SIZE, taken)

/** Ignora a primeira palavra do modelo quando ela repete a categoria. */
export function modelCodeFor(
  name: string,
  categoryName: string,
  taken: Set<string>
): string {
  const words = wordsOf(name)
  const category = wordsOf(categoryName)[0]
  const repeats =
    words.length > 1 && !!category && singular(words[0]) === singular(category)
  return firstFree(repeats ? words.slice(1) : words, MODEL_CODE_SIZE, taken)
}

/** Sigla digitada: livre, só com maiúsculas e sem acento. */
export function normalizeCode(value: string, { min, max }: CodeSize): string {
  const code = plain(value.trim())
  if (!new RegExp(`^[A-Z0-9]{${min},${max}}$`).test(code)) {
    throw new BadRequestException(
      `A sigla deve ter de ${min} a ${max} letras ou números, sem espaço nem símbolo.`
    )
  }
  return code
}

type CodeOwner = { id: string; name: string; code?: string | null }

/**
 * Sigla final entre `others`: a pedida, se estiver livre, ou uma sugerida.
 * Repetida é recusada dizendo de quem é e qual está livre.
 */
export function pickCode(
  others: CodeOwner[],
  size: CodeSize,
  suggest: (taken: Set<string>) => string,
  requested?: string
): string {
  const taken = new Set(others.flatMap((o) => (o.code ? [o.code] : [])))
  if (requested === undefined) return suggest(taken)
  const code = normalizeCode(requested, size)
  const owner = others.find((o) => o.code === code)
  if (owner) {
    throw new ConflictException(
      `A sigla ${code} já é de "${owner.name}". Escolha outra, como ${suggest(taken)}.`
    )
  }
  return code
}
