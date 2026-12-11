// Funcoes puras do coletor do Instagram (so o que a pagina publica entrega).

const NOMEADAS = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

/** Decodifica entidades HTML nomeadas, decimais e hexadecimais. */
export function decodeEntities(texto) {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, corpo) => {
    if (corpo[0] === '#') {
      const codigo =
        corpo[1].toLowerCase() === 'x'
          ? Number.parseInt(corpo.slice(2), 16)
          : Number.parseInt(corpo.slice(1), 10)
      return Number.isFinite(codigo) ? String.fromCodePoint(codigo) : inteiro
    }
    return NOMEADAS[corpo.toLowerCase()] ?? inteiro
  })
}

/** Desfaz o escape de string JSON (\/ e \uXXXX) de um trecho do JSON embutido. */
function desescapaJson(valor) {
  try {
    return JSON.parse(`"${valor}"`)
  } catch {
    return valor.replace(/\\\//g, '/')
  }
}

function meta(html, propriedade) {
  const re = new RegExp(
    `<meta[^>]*property="${propriedade}"[^>]*content="([^"]*)"`,
    'i'
  )
  const m = html.match(re)
  return m ? decodeEntities(m[1]) : null
}

function inteiro(texto) {
  return texto ? Number.parseInt(texto.replace(/[,.\s]/g, ''), 10) : null
}

/** URLs de imagens de posts presentes no JSON embutido (sem repetir; no maximo `limite`). */
export function extractPostImages(html, limite) {
  const urls = []
  for (const m of html.matchAll(/"display_url"\s*:\s*"([^"]+)"/g)) {
    const url = desescapaJson(m[1])
    if (!urls.includes(url)) urls.push(url)
    if (urls.length >= limite) break
  }
  return urls
}

/** Extrai nome, handle, bio, avatar e contagens do HTML publico do perfil. */
export function parseProfileHtml(html, limitePosts = 40) {
  const titulo = meta(html, 'og:title') ?? ''
  const mTitulo = titulo.match(/^(.*?)\s*\(@([^)]+)\)/)
  const descricao = meta(html, 'og:description') ?? ''
  const bioJson = html.match(/"biography"\s*:\s*"((?:[^"\\]|\\.)*)"/)
  const hd = html.match(/"profile_pic_url_hd"\s*:\s*"((?:[^"\\]|\\.)*)"/)
  const bio = bioJson ? desescapaJson(bioJson[1]).trim() : ''
  return {
    name: mTitulo ? mTitulo[1].trim() : titulo || null,
    handle: mTitulo ? mTitulo[2] : null,
    bio: bio || null,
    avatarUrl: hd ? desescapaJson(hd[1]) : meta(html, 'og:image'),
    followers: inteiro(descricao.match(/([\d.,]+)\s+Followers/i)?.[1]),
    posts: inteiro(descricao.match(/([\d.,]+)\s+Posts/i)?.[1]),
    postImages: extractPostImages(html, limitePosts)
  }
}

// ---- Cor e contraste ----

const hex = (n) => Math.round(n).toString(16).padStart(2, '0')
export const toHex = ({ r, g, b }) => `#${hex(r)}${hex(g)}${hex(b)}`
const fromHex = (h) => ({
  r: Number.parseInt(h.slice(1, 3), 16),
  g: Number.parseInt(h.slice(3, 5), 16),
  b: Number.parseInt(h.slice(5, 7), 16)
})

function luminancia({ r, g, b }) {
  const canal = (v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
}

/** Razao de contraste WCAG entre duas cores hex. */
export function contrastRatio(a, b) {
  const [la, lb] = [luminancia(fromHex(a)), luminancia(fromHex(b))].sort(
    (x, y) => y - x
  )
  return (la + 0.05) / (lb + 0.05)
}

function rgbParaHsl({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h
  if (max === R) h = ((G - B) / d) % 6
  else if (max === G) h = (B - R) / d + 2
  else h = (R - G) / d + 4
  return { h: (h * 60 + 360) % 360, s, l }
}

function hslParaRgb({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 }
}

const hsl = (h, s, l) => toHex(hslParaRgb({ h, s, l }))

/**
 * Deriva a paleta a partir da cor dominante: primaria escurecida (texto branco sobre ela passa AA),
 * secundaria champagne, acento dourado, fundo marfim e texto marrom escuro.
 */
export function pickPalette(dominante) {
  const { h, s } = rgbParaHsl(dominante)
  const matiz = s < 0.08 ? 35 : h // cinza: cai para o tom quente de joalheria
  let primary = hsl(matiz, Math.min(Math.max(s, 0.3), 0.6), 0.34)
  for (
    let l = 0.34;
    contrastRatio('#ffffff', primary) < 4.5 && l > 0.1;
    l -= 0.02
  )
    primary = hsl(matiz, Math.min(Math.max(s, 0.3), 0.6), l)
  const background = '#faf6f0'
  const text = '#2b2118'
  return {
    primary,
    secondary: hsl(matiz, 0.35, 0.86),
    accent: '#b8893b',
    background,
    text
  }
}
