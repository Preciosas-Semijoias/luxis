import { describe, expect, it } from 'vitest'
import imageLoader from './image-loader'

const id = '0a1b2c3d-0000-4000-8000-000000000001'
const base = `https://d111.cloudfront.net/product-models/${id}`
const campaign = `http://localhost:4010/media/files/campaigns/${id}`

describe('imageLoader', () => {
  // Produto é 3:4: a largura da variante é 3/4 do lado maior (360 e 720).
  it.each([
    [256, `${base}-thumb.jpg`],
    [360, `${base}-thumb.jpg`],
    [361, `${base}-medium.jpg`],
    [720, `${base}-medium.jpg`],
    [721, `${base}.png`],
    [2400, `${base}.png`]
  ])('produto na largura %i', (width, esperado) => {
    expect(imageLoader({ src: `${base}.png`, width })).toBe(esperado)
  })

  it.each(['jpg', 'webp'])(
    'troca a extensão %s pela variante em JPEG',
    (ext) => {
      expect(imageLoader({ src: `${base}.${ext}`, width: 320 })).toBe(
        `${base}-thumb.jpg`
      )
    }
  )

  // Banner é paisagem: o lado maior é a própria largura.
  it.each([
    [480, `${campaign}-thumb.jpg`],
    [481, `${campaign}-medium.jpg`],
    [960, `${campaign}-medium.jpg`],
    [961, `${campaign}.jpg`]
  ])('campanha na largura %i', (width, esperado) => {
    expect(imageLoader({ src: `${campaign}.jpg`, width })).toBe(esperado)
  })

  it.each([
    '/brand/avatar.webp',
    'https://picsum.photos/600/800',
    `${base}-thumb.jpg`,
    `${base}.png?x=1`,
    `https://d111.cloudfront.net/outros/${id}.jpg`,
    'https://d111.cloudfront.net/product-models/foto.jpg'
  ])('não mexe em %s', (src) => {
    expect(imageLoader({ src, width: 320 })).toBe(src)
  })
})
