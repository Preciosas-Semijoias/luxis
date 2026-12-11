import { BadRequestException, NotFoundException } from '@nestjs/common'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { CreateProductModelUseCase } from '@/modules/product-model/application/use-cases/create-product-model.use-case'
import { UpdateProductModelUseCase } from '@/modules/product-model/application/use-cases/update-product-model.use-case'
import { SetProductModelPublicationUseCase } from '@/modules/product-model/application/use-cases/set-product-model-publication.use-case'
import { SetProductModelFeaturedUseCase } from '@/modules/product-model/application/use-cases/set-product-model-featured.use-case'
import { SetProductModelSortOrderUseCase } from '@/modules/product-model/application/use-cases/set-product-model-sort-order.use-case'
import { ReplaceProductModelImagesUseCase } from '@/modules/product-model/application/use-cases/replace-product-model-images.use-case'
import { SetProductModelSlugUseCase } from '@/modules/product-model/application/use-cases/set-product-model-slug.use-case'

const BASE = 'https://cdn.example.test/'
const mediaStub = () => ({
  assertOwnUrl: jest.fn((url: string) => {
    if (!url.startsWith(BASE)) throw new BadRequestException('fora do S3')
  }),
  deleteByPublicUrl: jest.fn().mockResolvedValue(undefined)
})

const ID = '00000000-0000-0000-0000-000000000001' as const
const CAT = '00000000-0000-0000-0000-0000000000c1' as const

const model = (name = 'Anel Solitario', slug = 'anel-solitario') =>
  new ProductModel(
    ID,
    new ModelName(name),
    CAT,
    new Currency('99.90'),
    ProductModelStatus.ACTIVE,
    undefined,
    undefined,
    new Slug(slug)
  )

const repoWith = (found: ProductModel | null, taken: string[] = []) => ({
  findById: jest.fn().mockResolvedValue(found),
  existsBySlug: jest.fn(async (s: string) => taken.includes(s)),
  isImageUrlReferenced: jest.fn().mockResolvedValue(false),
  create: jest.fn(async (m: ProductModel) => m),
  update: jest.fn(async (m: ProductModel) => m)
})

describe('criar modelo', () => {
  it('gera o slug do nome, com sufixo em colisão, e semeia a galeria com a foto', async () => {
    const repo = repoWith(null, ['anel-solitario'])
    const uc = new CreateProductModelUseCase(
      repo as never,
      mediaStub() as never
    )
    const created = await uc.execute({
      name: 'Anel Solitario',
      categoryId: CAT,
      suggestedPrice: '10.00',
      photoUrl: 'https://cdn.example.test/product-models/a.jpg'
    })
    expect(created.slug?.getValue()).toBe('anel-solitario-2')
    expect(created.images).toHaveLength(1)
    expect(created.images[0].position).toBe(0)
    expect(created.publishedAt).toBeNull()
  })
})

describe('foto principal fora do armazenamento de mídia', () => {
  it('criar e atualizar recusam photoUrl de fora com 400', async () => {
    const repo = repoWith(model())
    await expect(
      new CreateProductModelUseCase(
        repo as never,
        mediaStub() as never
      ).execute({
        name: 'X',
        categoryId: CAT,
        suggestedPrice: '10.00',
        photoUrl: 'https://legado.example.test/x/a.jpg'
      })
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      new UpdateProductModelUseCase(
        repo as never,
        mediaStub() as never
      ).execute(ID, { photoUrl: 'https://legado.example.test/x/a.jpg' })
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.create).not.toHaveBeenCalled()
    expect(repo.update).not.toHaveBeenCalled()
  })
})

describe('atualizar modelo', () => {
  it('renomear um modelo não publicado regenera o slug', async () => {
    const repo = repoWith(model())
    const uc = new UpdateProductModelUseCase(
      repo as never,
      mediaStub() as never
    )
    const out = await uc.execute(ID, { name: 'Brinco Perola' })
    expect(out.slug?.getValue()).toBe('brinco-perola')
  })

  it('renomear um modelo publicado mantém o slug e os campos de catálogo', async () => {
    const m = model()
    m.setImages([{ url: 'https://cdn.example.test/product-models/a.jpg' }])
    m.publish(new Date('2026-12-04T10:00:00Z'))
    m.feature()
    m.setSortOrder(7)
    const repo = repoWith(m)
    const uc = new UpdateProductModelUseCase(
      repo as never,
      mediaStub() as never
    )
    const out = await uc.execute(ID, { name: 'Brinco Perola' })
    expect(out.slug?.getValue()).toBe('anel-solitario')
    expect(out.publishedAt).not.toBeNull()
    expect(out.isFeatured).toBe(true)
    expect(out.sortOrder).toBe(7)
    expect(out.images).toHaveLength(1)
  })

  it('trocar photoUrl atualiza a imagem de posição 0 da galeria', async () => {
    const m = model()
    m.setImages([
      { url: 'https://cdn.example.test/product-models/a.jpg', alt: 'frente' },
      { url: 'https://cdn.example.test/product-models/b.jpg' }
    ])
    const uc = new UpdateProductModelUseCase(
      repoWith(m) as never,
      mediaStub() as never
    )
    const out = await uc.execute(ID, {
      photoUrl: 'https://cdn.example.test/product-models/n.jpg'
    })
    expect(out.images[0].url).toBe(
      'https://cdn.example.test/product-models/n.jpg'
    )
    expect(out.images[0].alt).toBe('frente')
    expect(out.images[1].url).toBe(
      'https://cdn.example.test/product-models/b.jpg'
    )
    expect(out.photoUrl?.getValue()).toBe(
      'https://cdn.example.test/product-models/n.jpg'
    )
  })
})

describe('casos de uso do catálogo', () => {
  it('404 quando o modelo não existe', async () => {
    const repo = repoWith(null)
    await expect(
      new SetProductModelPublicationUseCase(repo as never).execute(ID, true)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      new SetProductModelFeaturedUseCase(repo as never).execute(ID, true)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      new SetProductModelSortOrderUseCase(repo as never).execute(ID, 1)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      new ReplaceProductModelImagesUseCase(
        repo as never,
        mediaStub() as never
      ).execute(ID, [])
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      new SetProductModelSlugUseCase(repo as never).execute(ID, 'x')
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('publicar sem imagem dá 400 e não grava', async () => {
    const repo = repoWith(model())
    await expect(
      new SetProductModelPublicationUseCase(repo as never).execute(ID, true)
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('publica e despublica', async () => {
    const m = model()
    m.setImages([{ url: 'https://cdn.example.test/product-models/a.jpg' }])
    const repo = repoWith(m)
    const uc = new SetProductModelPublicationUseCase(repo as never)
    expect((await uc.execute(ID, true)).publishedAt).toBeInstanceOf(Date)
    expect((await uc.execute(ID, false)).publishedAt).toBeNull()
  })

  it('agenda a publicação para uma data futura', async () => {
    const m = model()
    m.setImages([{ url: 'https://cdn.example.test/product-models/a.jpg' }])
    const repo = repoWith(m)
    const uc = new SetProductModelPublicationUseCase(repo as never)
    const at = new Date(Date.now() + 3 * 24 * 3600 * 1000)
    const out = await uc.execute(ID, true, at)
    expect(out.publishedAt?.getTime()).toBe(at.getTime())
    expect(repo.update).toHaveBeenCalledTimes(1)
  })

  it('agendar no passado ou sem publicar dá 400 e não grava', async () => {
    const m = model()
    m.setImages([{ url: 'https://cdn.example.test/product-models/a.jpg' }])
    const repo = repoWith(m)
    const uc = new SetProductModelPublicationUseCase(repo as never)
    await expect(
      uc.execute(ID, true, new Date(Date.now() - 1000))
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      uc.execute(ID, false, new Date(Date.now() + 86_400_000))
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('agendar sem imagem dá 400 e não grava', async () => {
    const repo = repoWith(model())
    await expect(
      new SetProductModelPublicationUseCase(repo as never).execute(
        ID,
        true,
        new Date(Date.now() + 86_400_000)
      )
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('destaca e ordena', async () => {
    const repo = repoWith(model())
    const featured = await new SetProductModelFeaturedUseCase(
      repo as never
    ).execute(ID, true)
    expect(featured.isFeatured).toBe(true)
    const sorted = await new SetProductModelSortOrderUseCase(
      repo as never
    ).execute(ID, 3)
    expect(sorted.sortOrder).toBe(3)
  })

  it('substitui a galeria', async () => {
    const repo = repoWith(model())
    const out = await new ReplaceProductModelImagesUseCase(
      repo as never,
      mediaStub() as never
    ).execute(ID, [{ url: 'https://cdn.example.test/product-models/a.jpg' }])
    expect(out.images).toHaveLength(1)
    expect(out.photoUrl?.getValue()).toBe(
      'https://cdn.example.test/product-models/a.jpg'
    )
  })

  it('galeria: recusa URL de fora (400) e apaga do S3 só o que saiu', async () => {
    const m = model()
    m.setImages([
      { url: 'https://cdn.example.test/product-models/a.jpg' },
      { url: 'https://cdn.example.test/product-models/b.jpg' }
    ])
    const repo = repoWith(m)
    const media = mediaStub()
    const uc = new ReplaceProductModelImagesUseCase(
      repo as never,
      media as never
    )
    await expect(
      uc.execute(ID, [{ url: 'https://legado.example.test/x/a.jpg' }])
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.update).not.toHaveBeenCalled()
    expect(media.deleteByPublicUrl).not.toHaveBeenCalled()

    await uc.execute(ID, [
      { url: 'https://cdn.example.test/product-models/b.jpg' },
      { url: 'https://cdn.example.test/product-models/c.jpg' }
    ])
    expect(media.deleteByPublicUrl).toHaveBeenCalledTimes(1)
    expect(media.deleteByPublicUrl).toHaveBeenCalledWith(
      'https://cdn.example.test/product-models/a.jpg'
    )
  })

  it('galeria: reenviar a galeria legada já salva é aceito; URL nova de fora é recusada', async () => {
    const legacy = 'https://legado.example.test/x/a.jpg'
    const m = model()
    m.setImages([{ url: legacy }])
    const repo = repoWith(m)
    const uc = new ReplaceProductModelImagesUseCase(
      repo as never,
      mediaStub() as never
    )
    const out = await uc.execute(ID, [{ url: legacy, alt: 'frente' }])
    expect(out.images[0].url).toBe(legacy)
    await expect(
      uc.execute(ID, [{ url: legacy }, { url: 'https://picsum.photos/n.jpg' }])
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('galeria vazia mantém photoUrl e não apaga o objeto dela do S3', async () => {
    const url = 'https://cdn.example.test/product-models/a.jpg'
    const m = model()
    m.setImages([{ url }])
    const media = mediaStub()
    const out = await new ReplaceProductModelImagesUseCase(
      repoWith(m) as never,
      media as never
    ).execute(ID, [])
    expect(out.images).toHaveLength(0)
    expect(out.photoUrl?.getValue()).toBe(url)
    expect(media.deleteByPublicUrl).not.toHaveBeenCalled()
  })

  it('atualizar: reenviar a photoUrl legada já salva é aceito; outra de fora é recusada', async () => {
    const legacy = 'https://dummyimage.com/600x800.jpg'
    const m = new ProductModel(
      ID,
      new ModelName('Anel Solitario'),
      CAT,
      new Currency('99.90'),
      ProductModelStatus.ACTIVE,
      undefined,
      new ImageURL(legacy),
      new Slug('anel-solitario')
    )
    const uc = new UpdateProductModelUseCase(
      repoWith(m) as never,
      mediaStub() as never
    )
    const out = await uc.execute(ID, { photoUrl: legacy, name: 'Outro' })
    expect(out.photoUrl?.getValue()).toBe(legacy)
    await expect(
      uc.execute(ID, { photoUrl: 'https://picsum.photos/n.jpg' })
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('atualizar: reenviar a URL de outra imagem da galeria atual também é aceito', async () => {
    const legacy = 'https://legado.example.test/x/b.jpg'
    const m = model()
    m.setImages([
      { url: 'https://cdn.example.test/product-models/a.jpg' },
      { url: legacy }
    ])
    const out = await new UpdateProductModelUseCase(
      repoWith(m) as never,
      mediaStub() as never
    ).execute(ID, { photoUrl: legacy })
    expect(out.photoUrl?.getValue()).toBe(legacy)
  })

  it('edita o slug manualmente: valida formato e unicidade', async () => {
    const repo = repoWith(model(), ['ja-usado'])
    const uc = new SetProductModelSlugUseCase(repo as never)
    const out = await uc.execute(ID, 'novo-slug')
    expect(out.slug?.getValue()).toBe('novo-slug')
    await expect(uc.execute(ID, 'Inválido!')).rejects.toBeInstanceOf(
      BadRequestException
    )
    await expect(uc.execute(ID, 'ja-usado')).rejects.toThrow(/em uso/)
    expect(repo.existsBySlug).toHaveBeenCalledWith('novo-slug', ID)
  })
})

describe('foco e órfãos ao trocar a foto principal', () => {
  const A = 'https://cdn.example.test/product-models/a.jpg'
  const B = 'https://cdn.example.test/product-models/b.jpg'
  const N = 'https://cdn.example.test/product-models/n.jpg'
  const withFocus = () => {
    const m = model()
    m.setImages([
      { url: A, focusX: 20, focusY: 80 },
      { url: B, focusX: 10, focusY: 90 }
    ])
    return m
  }

  it('URL nova volta o foco da posição 0 a 50/50 e preserva o das outras', async () => {
    const out = await new UpdateProductModelUseCase(
      repoWith(withFocus()) as never,
      mediaStub() as never
    ).execute(ID, { photoUrl: N })
    expect([out.images[0].focusX, out.images[0].focusY]).toEqual([50, 50])
    expect([out.images[1].focusX, out.images[1].focusY]).toEqual([10, 90])
  })

  it('a mesma URL preserva o foco', async () => {
    const out = await new UpdateProductModelUseCase(
      repoWith(withFocus()) as never,
      mediaStub() as never
    ).execute(ID, { photoUrl: A, name: 'Outro' })
    expect([out.images[0].focusX, out.images[0].focusY]).toEqual([20, 80])
  })

  it('trocar a photoUrl apaga o objeto antigo do S3', async () => {
    const media = mediaStub()
    await new UpdateProductModelUseCase(
      repoWith(withFocus()) as never,
      media as never
    ).execute(ID, { photoUrl: N })
    expect(media.deleteByPublicUrl).toHaveBeenCalledTimes(1)
    expect(media.deleteByPublicUrl).toHaveBeenCalledWith(A)
  })

  it('não apaga o objeto antigo se outro registro o referencia', async () => {
    const repo = repoWith(withFocus())
    repo.isImageUrlReferenced.mockResolvedValue(true)
    const media = mediaStub()
    await new UpdateProductModelUseCase(repo as never, media as never).execute(
      ID,
      { photoUrl: N }
    )
    expect(media.deleteByPublicUrl).not.toHaveBeenCalled()
  })

  it('replace-images apaga também a photoUrl antiga fora da galeria nova', async () => {
    const legacy = 'https://cdn.example.test/product-models/legacy.jpg'
    const m = new ProductModel(
      ID,
      new ModelName('Anel Solitario'),
      CAT,
      new Currency('99.90'),
      ProductModelStatus.ACTIVE,
      undefined,
      new ImageURL(legacy),
      new Slug('anel-solitario')
    )
    const media = mediaStub()
    await new ReplaceProductModelImagesUseCase(
      repoWith(m) as never,
      media as never
    ).execute(ID, [{ url: N }])
    expect(media.deleteByPublicUrl).toHaveBeenCalledWith(legacy)
  })

  it('replace-images não apaga o que outro modelo ainda usa', async () => {
    const m = withFocus()
    const repo = repoWith(m)
    repo.isImageUrlReferenced.mockImplementation(async (u: string) => u === A)
    const media = mediaStub()
    await new ReplaceProductModelImagesUseCase(
      repo as never,
      media as never
    ).execute(ID, [{ url: N }])
    expect(media.deleteByPublicUrl).toHaveBeenCalledTimes(1)
    expect(media.deleteByPublicUrl).toHaveBeenCalledWith(B)
  })
})
