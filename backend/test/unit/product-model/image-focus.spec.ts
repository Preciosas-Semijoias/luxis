import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { ReplaceProductModelImagesDto } from '@/modules/product-model/application/dtos/catalog-publishing.dto'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'

const url = 'https://img.example.com/p1.jpg'
const errorsFor = async (image: Record<string, unknown>) =>
  (
    await validate(
      plainToInstance(ReplaceProductModelImagesDto, {
        images: [{ url, ...image }]
      })
    )
  ).length

const build = () =>
  new ProductModel(
    '00000000-0000-0000-0000-000000000001',
    new ModelName('Anel Solitario'),
    '00000000-0000-0000-0000-0000000000c1',
    new Currency('99.90'),
    ProductModelStatus.ACTIVE,
    undefined,
    undefined,
    new Slug('anel-solitario')
  )

describe('ReplaceProductModelImagesDto: ponto de foco', () => {
  it('aceita sem foco, nos limites e no meio', async () => {
    expect(await errorsFor({})).toBe(0)
    expect(await errorsFor({ focusX: 0, focusY: 100 })).toBe(0)
    expect(await errorsFor({ focusX: 37, focusY: 63 })).toBe(0)
  })

  it.each([
    ['101', { focusX: 101 }],
    ['-1', { focusY: -1 }],
    ['12.5', { focusX: 12.5 }],
    ['texto', { focusY: 'meio' }]
  ])('recusa foco %s', async (_n, image) => {
    expect(await errorsFor(image)).toBeGreaterThan(0)
  })
})

describe('ProductModel.setImages: foco', () => {
  it('sem foco usa 50/50', () => {
    const m = build()
    m.setImages([{ url }])
    expect(m.images[0].focusX).toBe(50)
    expect(m.images[0].focusY).toBe(50)
  })

  it('guarda o foco informado, por imagem', () => {
    const m = build()
    m.setImages([
      { url, focusX: 10, focusY: 90 },
      { url: 'https://img.example.com/p2.jpg', focusX: 0 }
    ])
    expect(m.images.map((i) => [i.focusX, i.focusY])).toEqual([
      [10, 90],
      [0, 50]
    ])
  })

  it('recusa foco fora de 0-100 ou não inteiro no domínio', () => {
    expect(() => build().setImages([{ url, focusX: 101 }])).toThrow()
    expect(() => build().setImages([{ url, focusY: -1 }])).toThrow()
    expect(() => build().setImages([{ url, focusX: 1.5 }])).toThrow()
  })
})
