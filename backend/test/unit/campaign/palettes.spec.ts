import { readFileSync } from 'fs'
import { resolve } from 'path'
import {
  PALETTES,
  PaletteKey,
  THEME_TOKENS,
  paletteTokensToCssVars
} from '@/modules/campaign/domain/palettes'
import {
  TEXT_PAIRS,
  contrastRatio
} from '@/modules/campaign/domain/services/contrast'

const HEX = /^#[0-9a-f]{6}$/
const keys = Object.keys(PALETTES) as PaletteKey[]

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)

describe('contrastRatio', () => {
  it('preto sobre branco é 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })

  it('é simétrico e 1 para cores iguais', () => {
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5)
    expect(contrastRatio('#336699', '#ffffff')).toBeCloseTo(
      contrastRatio('#ffffff', '#336699'),
      8
    )
  })
})

describe('PALETTES', () => {
  it('tem as 14 paletas do catálogo fechado, todas com nome de cor', () => {
    expect([...keys].sort()).toEqual(
      [
        'padrao',
        'vinho',
        'rosa',
        'lavanda',
        'carmim',
        'grafite',
        'oceano',
        'terracota',
        'esmeralda',
        'safira',
        'ameixa',
        'coral',
        'salvia',
        'dourado'
      ].sort()
    )
  })

  it('nenhuma chave ou rótulo cita data comemorativa', () => {
    const festive =
      /natal|m[aã]es|p[aá]scoa|namorados|black|friday|ver[aã]o|outono/i
    for (const key of keys) {
      expect(key).not.toMatch(festive)
      expect(PALETTES[key].label).not.toMatch(festive)
    }
  })

  it('padrao espelha o @theme do globals.css do site', () => {
    const css = readFileSync(
      resolve(__dirname, '../../../../site/src/app/globals.css'),
      'utf8'
    )
    for (const token of THEME_TOKENS) {
      const m = css.match(
        new RegExp(`--color-${kebab(token)}:\\s*(#[0-9a-fA-F]{6})`)
      )
      expect(m).not.toBeNull()
      expect(PALETTES.padrao.tokens[token]).toBe(m![1].toLowerCase())
    }
  })

  it.each(keys)('%s tem todos os tokens em hex válido e rótulo', (key) => {
    expect(PALETTES[key].label.length).toBeGreaterThan(0)
    for (const token of THEME_TOKENS) {
      expect(PALETTES[key].tokens[token]).toMatch(HEX)
    }
    expect(Object.keys(PALETTES[key].tokens).sort()).toEqual(
      [...THEME_TOKENS].sort()
    )
  })

  describe.each(keys)('contraste AA em %s', (key) => {
    it.each(TEXT_PAIRS.map((p, i) => [i, p] as const))('par %i', (_i, pair) => {
      const t = PALETTES[key].tokens
      const fg = pair.fg === '#ffffff' ? pair.fg : t[pair.fg]
      const ratio = contrastRatio(fg, t[pair.bg])
      expect(ratio).toBeGreaterThanOrEqual(pair.min)
    })
  })
})

describe('paletteTokensToCssVars', () => {
  it.each(keys)('%s devolve só --color-* com #rrggbb', (key) => {
    const vars = paletteTokensToCssVars(key)
    expect(Object.keys(vars)).toHaveLength(THEME_TOKENS.length)
    for (const [k, v] of Object.entries(vars)) {
      expect(k).toMatch(/^--color-[a-z-]+$/)
      expect(v).toMatch(HEX)
    }
    expect(vars['--color-primary-hover']).toBe(
      PALETTES[key].tokens.primaryHover
    )
  })
})
