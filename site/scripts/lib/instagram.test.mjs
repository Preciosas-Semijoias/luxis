import { describe, expect, it } from 'vitest'
import {
  contrastRatio,
  decodeEntities,
  extractPostImages,
  parseProfileHtml,
  pickPalette
} from './instagram.mjs'

const HTML_BASICO = `<html><head>
<meta property="og:image" content="https://scontent.example/a.jpg?x=1&amp;y=2" />
<meta property="og:title" content="Loja &#xf3;tima (&#064;loja) &#x2022; Instagram photos and videos" />
<meta property="og:description" content="1,962 Followers, 142 Following, 233 Posts - See Instagram photos" />
</head></html>`

describe('decodeEntities', () => {
  it('decodifica entidades nomeadas, decimais e hexadecimais', () => {
    expect(decodeEntities('a&amp;b &#064; &#xf3; &quot;x&quot;')).toBe(
      'a&b @ ó "x"'
    )
  })
})

describe('parseProfileHtml', () => {
  it('extrai nome, avatar e contagens das metatags publicas', () => {
    const p = parseProfileHtml(HTML_BASICO)
    expect(p.name).toBe('Loja ótima')
    expect(p.handle).toBe('loja')
    expect(p.avatarUrl).toBe('https://scontent.example/a.jpg?x=1&y=2')
    expect(p.followers).toBe(1962)
    expect(p.posts).toBe(233)
    expect(p.bio).toBeNull()
    expect(p.postImages).toEqual([])
  })

  it('prefere profile_pic_url_hd e biografia do JSON embutido quando existirem', () => {
    const html = `${HTML_BASICO}<script>{"biography":"Semijoias com amor","profile_pic_url_hd":"https:\\/\\/scontent.example\\/hd.jpg?a=1\\u0026b=2"}</script>`
    const p = parseProfileHtml(html)
    expect(p.bio).toBe('Semijoias com amor')
    expect(p.avatarUrl).toBe('https://scontent.example/hd.jpg?a=1&b=2')
  })
})

describe('extractPostImages', () => {
  it('le display_url sem repetir e respeita o limite', () => {
    const html =
      '"display_url":"https:\\/\\/c.example\\/1.jpg","display_url":"https:\\/\\/c.example\\/1.jpg","display_url":"https:\\/\\/c.example\\/2.jpg"'
    expect(extractPostImages(html, 40)).toEqual([
      'https://c.example/1.jpg',
      'https://c.example/2.jpg'
    ])
    expect(extractPostImages(html, 1)).toEqual(['https://c.example/1.jpg'])
  })
})

describe('contrastRatio', () => {
  it('preto sobre branco vale 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
  })
})

describe('pickPalette', () => {
  it('devolve texto com contraste AA (>= 4.5) sobre o fundo', () => {
    const pal = pickPalette({ r: 200, g: 150, b: 120 })
    expect(contrastRatio(pal.text, pal.background)).toBeGreaterThanOrEqual(4.5)
    expect(pal.primary).toMatch(/^#[0-9a-f]{6}$/)
  })
})
