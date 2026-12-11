import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'

// Os testes de tela simulam o next-intl; aqui as chaves usadas nos componentes
// são conferidas contra as mensagens reais (chave inexistente ou que virou objeto
// dá INSUFFICIENT_PATH / MISSING_MESSAGE só no navegador).
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return files(full)
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [full] : []
  })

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

describe('mensagens do Catálogo', () => {
  for (const [locale, messages] of [
    ['pt', pt],
    ['en', en]
  ] as const) {
    it(`toda chave estática de t() resolve para texto (${locale})`, () => {
      const problems: string[] = []
      for (const file of files(__dirname)) {
        const src = readFileSync(file, 'utf8')
        const decls = [
          ...src.matchAll(
            /const (\w+) = useTranslations\(\s*['"]([\w.]+)['"]\s*\)/g
          )
        ]
        for (const [, fn, ns] of decls) {
          // Só confere arquivos com uma declaração por nome (evita ambiguidade)
          if (decls.filter((d) => d[1] === fn).length > 1) continue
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
