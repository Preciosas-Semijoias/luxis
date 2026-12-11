import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { brand } from '@/config/brand'

const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8')

// Le `--color-<nome>: #hex;` do @theme.
const token = (name: string) => {
  const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))
  if (!match) throw new Error(`token --color-${name} ausente em globals.css`)
  return match[1].toLowerCase()
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('tokens de cor (globals.css x brand.ts)', () => {
  it.each(Object.entries(brand.palette))(
    '--color-%s espelha brand.palette',
    (name, hex) => {
      expect(token(name)).toBe(hex.toLowerCase())
    }
  )
})

describe('contraste (WCAG AA)', () => {
  const bg = token('background')
  it.each([
    ['text', 'background', 4.5],
    ['muted', 'background', 4.5],
    ['muted', 'surface', 4.5],
    ['primary', 'background', 4.5],
    ['text', 'secondary', 4.5],
    ['text', 'accent-hover', 4.5],
    ['accent-strong', 'background', 4.5]
  ])('%s sobre %s >= %d', (fg, back, min) => {
    expect(contrast(token(fg), token(back))).toBeGreaterThanOrEqual(min)
  })

  it('texto branco sobre primary e primary-hover', () => {
    expect(contrast('#ffffff', token('primary'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', token('primary-hover'))).toBeGreaterThanOrEqual(
      4.5
    )
  })

  it('anel de foco e borda de controle >= 3:1 sobre o fundo', () => {
    expect(contrast(token('accent-strong'), bg)).toBeGreaterThanOrEqual(3)
    expect(contrast(token('border-strong'), bg)).toBeGreaterThanOrEqual(3)
  })
})

describe('tipografia', () => {
  it('layout carrega as fontes da marca e globals expoe as variaveis', () => {
    const layout = readFileSync(
      new URL('./[locale]/layout.tsx', import.meta.url),
      'utf8'
    )
    expect(layout).toContain(brand.typography.heading.replace(/ /g, '_'))
    expect(layout).toContain(brand.typography.body)
    expect(css).toContain('--font-heading')
    expect(css).toContain('--font-body')
  })
})
