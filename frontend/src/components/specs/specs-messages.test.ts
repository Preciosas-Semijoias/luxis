import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'

const resolve = (messages: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[key]
          : undefined,
      messages
    )

const keysOf = (node: unknown, prefix = ''): string[] =>
  node && typeof node === 'object'
    ? Object.entries(node).flatMap(([k, v]) =>
        keysOf(v, prefix ? `${prefix}.${k}` : k)
      )
    : [prefix]

const NAMESPACES = [
  'Specs',
  'QualitySuppliers',
  'QualityOccurrences',
  'HookFeedback.specs',
  'BatchesTable',
  'ModelsTable'
]

const files = readdirSync(__dirname)
  .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
  .map((name) => join(__dirname, name))

describe('mensagens de Especificações', () => {
  it('pt e en têm as mesmas chaves, sem chave faltando', () => {
    for (const ns of NAMESPACES) {
      expect(keysOf(resolve(en, ns)).sort(), ns).toEqual(
        keysOf(resolve(pt, ns)).sort()
      )
    }
  })

  it('rótulo OUT_OF_SPEC existe em pt e en', () => {
    expect(resolve(pt, 'QualityOccurrences.reasons.OUT_OF_SPEC')).toBe(
      'Fora do combinado'
    )
    expect(resolve(en, 'QualityOccurrences.reasons.OUT_OF_SPEC')).toBe(
      'Out of spec'
    )
  })

  it('colunas novas da aba Fornecedores existem em pt e en', () => {
    for (const messages of [pt, en]) {
      for (const key of [
        'itemsConferred',
        'itemsOutOfSpec',
        'avgWeightDeviation'
      ]) {
        expect(typeof resolve(messages, `QualitySuppliers.${key}`), key).toBe(
          'string'
        )
      }
    }
  })

  it('todo motivo de item ignorado e todo status têm texto em pt e en', () => {
    for (const messages of [pt, en]) {
      for (const reason of [
        'NOT_IN_STOCK',
        'IN_PENDING_SHIPMENT',
        'IN_PENDING_SALE',
        'ALREADY_OPEN',
        'NO_SUPPLIER',
        'UNKNOWN'
      ]) {
        expect(
          typeof resolve(messages, `Specs.skipReasons.${reason}`),
          reason
        ).toBe('string')
      }
      for (const status of ['WITHIN', 'OUT', 'NOT_CONFERRED']) {
        expect(typeof resolve(messages, `Specs.status.${status}`), status).toBe(
          'string'
        )
      }
    }
  })

  for (const [locale, messages] of [
    ['pt', pt],
    ['en', en]
  ] as const) {
    it(`toda chave estática de t() resolve para texto (${locale})`, () => {
      const problems: string[] = []
      for (const file of files) {
        const src = readFileSync(file, 'utf8')
        const decls = [
          ...src.matchAll(
            /const (\w+) = useTranslations\(\s*['"]([\w.]+)['"]\s*\)/g
          )
        ]
        for (const [, fn, ns] of decls) {
          const calls = new Set(
            [
              ...src.matchAll(
                new RegExp(`\\b${fn}\\(\\s*['"]([\\w.]+)['"]`, 'g')
              )
            ].map((m) => m[1])
          )
          for (const key of calls) {
            if (typeof resolve(messages, `${ns}.${key}`) !== 'string') {
              problems.push(`${file.split('/src/')[1]}: ${ns}.${key}`)
            }
          }
        }
      }
      expect(problems).toEqual([])
    })
  }
})
