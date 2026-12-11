import type { ThemeToken } from '../palettes'

function channel(v: number): number {
  const s = v / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** Razão de contraste WCAG entre duas cores `#rrggbb` (1 a 21). */
export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg)
  const b = luminance(bg)
  const [hi, lo] = a >= b ? [a, b] : [b, a]
  return (hi + 0.05) / (lo + 0.05)
}

export interface TextPair {
  fg: ThemeToken | '#ffffff'
  bg: ThemeToken
  /** 4,5 para texto normal; 3 para texto grande, ícones e anel de foco. */
  min: 4.5 | 3
}

/** Pares texto/fundo que o site usa; toda paleta precisa passar em todos. */
export const TEXT_PAIRS: TextPair[] = [
  { fg: 'text', bg: 'background', min: 4.5 },
  { fg: 'text', bg: 'surface', min: 4.5 },
  { fg: 'text', bg: 'secondary', min: 4.5 },
  { fg: 'text', bg: 'secondaryHover', min: 4.5 },
  { fg: 'muted', bg: 'background', min: 4.5 },
  { fg: 'muted', bg: 'surface', min: 4.5 },
  { fg: 'muted', bg: 'secondary', min: 4.5 },
  { fg: 'primary', bg: 'background', min: 4.5 },
  { fg: 'primary', bg: 'surface', min: 4.5 },
  // Só em :hover (ícone do cartão, botão ghost): primary 3:1, primaryHover 4,5:1.
  { fg: 'primary', bg: 'secondary', min: 3 },
  { fg: 'primaryHover', bg: 'secondary', min: 4.5 },
  { fg: 'primaryHover', bg: 'background', min: 4.5 },
  { fg: 'primaryHover', bg: 'surface', min: 4.5 },
  { fg: '#ffffff', bg: 'primary', min: 4.5 },
  { fg: '#ffffff', bg: 'primaryHover', min: 4.5 },
  { fg: '#ffffff', bg: 'accentStrong', min: 4.5 },
  { fg: 'accentStrong', bg: 'background', min: 3 },
  { fg: 'accentStrong', bg: 'surface', min: 3 },
  { fg: 'borderStrong', bg: 'background', min: 3 },
  { fg: 'borderStrong', bg: 'surface', min: 3 }
]
