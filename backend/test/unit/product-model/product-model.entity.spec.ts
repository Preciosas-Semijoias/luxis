import { BadRequestException } from '@nestjs/common'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'

const ID = '00000000-0000-0000-0000-000000000001' as const
const CAT = '00000000-0000-0000-0000-0000000000c1' as const
const img = (n: number, alt?: string) => ({
  url: `https://img.example.com/p${n}.jpg`,
  alt
})

const build = () =>
  new ProductModel(
    ID,
    new ModelName('Anel Solitario'),
    CAT,
    new Currency('99.90'),
    ProductModelStatus.ACTIVE,
    undefined,
    undefined,
    new Slug('anel-solitario')
  )

describe('ProductModel (publicação do catálogo)', () => {
  it('nasce não publicado, sem destaque, ordem 0 e sem galeria', () => {
    const m = build()
    expect(m.publishedAt).toBeNull()
    expect(m.isFeatured).toBe(false)
    expect(m.sortOrder).toBe(0)
    expect(m.images).toEqual([])
  })

  it('publicar sem imagem falha com mensagem em português', () => {
    expect(() => build().publish(new Date())).toThrow(BadRequestException)
    expect(() => build().publish(new Date())).toThrow(/imagem/i)
  })

  it('publica com imagem e despublica', () => {
    const m = build()
    m.setImages([img(1)])
    const now = new Date('2026-12-04T10:00:00Z')
    m.publish(now)
    expect(m.publishedAt).toBe(now)
    m.unpublish()
    expect(m.publishedAt).toBeNull()
  })

  it('destaca e remove destaque', () => {
    const m = build()
    m.feature()
    expect(m.isFeatured).toBe(true)
    m.unfeature()
    expect(m.isFeatured).toBe(false)
  })

  it('ordenação aceita só inteiro', () => {
    const m = build()
    m.setSortOrder(5)
    expect(m.sortOrder).toBe(5)
    expect(() => m.setSortOrder(1.5)).toThrow(BadRequestException)
  })

  it('galeria mantém a ordem dada, numera de 0 e sincroniza photoUrl com a posição 0', () => {
    const m = build()
    m.setImages([img(2, 'frente'), img(1), img(3)])
    expect(m.images.map((i) => i.position)).toEqual([0, 1, 2])
    expect(m.images.map((i) => i.url)).toEqual([
      'https://img.example.com/p2.jpg',
      'https://img.example.com/p1.jpg',
      'https://img.example.com/p3.jpg'
    ])
    expect(m.images[0].alt).toBe('frente')
    expect(m.photoUrl?.getValue()).toBe('https://img.example.com/p2.jpg')
  })

  it('galeria aceita no máximo 10 imagens', () => {
    const m = build()
    const ten = Array.from({ length: 10 }, (_, i) => img(i))
    expect(() => m.setImages(ten)).not.toThrow()
    expect(() => m.setImages([...ten, img(11)])).toThrow(BadRequestException)
  })

  it('alt tem no máximo 200 caracteres', () => {
    expect(() => build().setImages([img(1, 'x'.repeat(201))])).toThrow(
      BadRequestException
    )
  })

  it('url inválida é rejeitada', () => {
    expect(() =>
      build().setImages([{ url: 'https://x.com/arquivo.pdf' }])
    ).toThrow(BadRequestException)
  })

  it('esvaziar a galeria de um modelo publicado falha', () => {
    const m = build()
    m.setImages([img(1)])
    m.publish(new Date())
    expect(() => m.setImages([])).toThrow(BadRequestException)
  })

  it('esvaziar a galeria de um modelo não publicado mantém photoUrl', () => {
    const m = build()
    m.photoUrl = new ImageURL('https://img.example.com/antiga.jpg')
    m.setImages([])
    expect(m.photoUrl?.getValue()).toBe('https://img.example.com/antiga.jpg')
  })
})
