import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'

// As telas de qualidade usam t() com chaves estáticas e dinâmicas
// (`reasons.${x}`); aqui as estáticas são conferidas contra as mensagens reais
// e os namespaces novos precisam ter as mesmas chaves em pt e en.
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
  'QualityPage',
  'QualityOccurrences',
  'QualityOpen',
  'QualityResolve',
  'QualityDispatch',
  'QualitySuppliers',
  'HookFeedback.quality',
  'PageIndex.admin.quality'
]

const files = readdirSync(__dirname)
  .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
  .map((name) => join(__dirname, name))

describe('mensagens de Qualidade', () => {
  it('pt e en têm as mesmas chaves nos namespaces novos', () => {
    for (const ns of NAMESPACES) {
      expect(keysOf(resolve(en, ns)).sort(), ns).toEqual(
        keysOf(resolve(pt, ns)).sort()
      )
      expect(keysOf(resolve(pt, ns)).length, ns).toBeGreaterThan(0)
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
