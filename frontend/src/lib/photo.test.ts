import { describe, expect, it } from 'vitest'
import { thumbUrl } from './photo'

const UUID = '123e4567-e89b-42d3-a456-426614174000'
const CDN = 'https://cdn.example.test'

describe('thumbUrl (convenção <uuid>.<ext> -> <uuid>-thumb.jpg)', () => {
  it.each(['jpg', 'png', 'webp'])('deriva a miniatura de .%s', (ext) => {
    expect(thumbUrl(`${CDN}/product-models/${UUID}.${ext}`)).toBe(
      `${CDN}/product-models/${UUID}-thumb.jpg`
    )
  })

  it.each(['jpg', 'png', 'webp'])('cobre campanha (.%s)', (ext) => {
    expect(thumbUrl(`${CDN}/campaigns/${UUID}.${ext}`)).toBe(
      `${CDN}/campaigns/${UUID}-thumb.jpg`
    )
  })

  it.each([
    'https://legado.example.test/image/upload/m.jpg',
    `${CDN}/product-models/abc.jpg`,
    `${CDN}/outra/${UUID}.jpg`,
    `${CDN}/product-models/${UUID}.gif`,
    `${CDN}/product-models/${UUID}-thumb.jpg`,
    `${CDN}/campaigns/${UUID}-medium.jpg`,
    `${CDN}/product-models/${UUID}.jpg?x=1`,
    ''
  ])('URL fora da convenção (legada) volta intacta: %p', (url) => {
    expect(thumbUrl(url)).toBe(url)
  })

  it('aceita undefined/null sem quebrar', () => {
    expect(thumbUrl(undefined)).toBeUndefined()
    expect(thumbUrl(null)).toBeNull()
  })
})
