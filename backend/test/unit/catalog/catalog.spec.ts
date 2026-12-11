import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import type { DataSource } from 'typeorm'
import { CatalogQueryDto } from '@/modules/catalog/application/dtos/catalog-query.dto'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import {
  CatalogTypeOrmQueryRepository,
  escapeLike
} from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { CategoryStatus } from '@/modules/category/domain/enums/category.enum'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { addCategory, addModel, makeCatalogDataSource } from './catalog-db'
import { noPromotionPricing } from './no-promotions'

describe('catálogo público: regras de visibilidade', () => {
  let ds: DataSource
  let list: ListCatalogUseCase
  let featured: ListFeaturedCatalogUseCase
  let getOne: GetCatalogItemUseCase
  let categories: ListPublicCategoriesUseCase
  let cat: string

  beforeEach(async () => {
    ds = await makeCatalogDataSource()
    const repo = new CatalogTypeOrmQueryRepository(ds)
    list = new ListCatalogUseCase(repo, noPromotionPricing as never)
    featured = new ListFeaturedCatalogUseCase(repo, noPromotionPricing as never)
    getOne = new GetCatalogItemUseCase(repo, noPromotionPricing as never)
    categories = new ListPublicCategoriesUseCase(repo)
    cat = await addCategory(ds, 'Brincos')
  })
  afterEach(async () => {
    await ds.destroy()
  })

  const slugs = async (q: Partial<CatalogQueryDto> = {}) =>
    (await list.execute({ page: 1, limit: 12, ...q })).items.map((i) => i.slug)

  it('mostra modelo publicado, com imagem e unidade em estoque', async () => {
    await addModel(ds, { categoryId: cat, slug: 'ok' })
    expect(await slugs()).toEqual(['ok'])
  })

  it('unidade atribuída (ASSIGNED) também conta como disponível', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'atribuido',
      units: [ProductStatus.ASSIGNED]
    })
    expect(await slugs()).toEqual(['atribuido'])
  })

  it('não publicado fica fora', async () => {
    await addModel(ds, { categoryId: cat, slug: 'rascunho', publishedAt: null })
    expect(await slugs()).toEqual([])
  })

  it('publicação futura fica fora', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'futuro',
      publishedAt: new Date(Date.now() + 86_400_000)
    })
    expect(await slugs()).toEqual([])
  })

  it('sem imagem fica fora', async () => {
    await addModel(ds, { categoryId: cat, slug: 'sem-foto', images: 0 })
    expect(await slugs()).toEqual([])
  })

  it('sem unidade disponível (nenhuma ou só vendidas) fica fora', async () => {
    await addModel(ds, { categoryId: cat, slug: 'sem-unidade', units: [] })
    await addModel(ds, {
      categoryId: cat,
      slug: 'vendido',
      units: [ProductStatus.SOLD, ProductStatus.SOLD]
    })
    expect(await slugs()).toEqual([])
  })

  it('modelo arquivado fica fora', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'arquivado',
      status: ProductModelStatus.ARCHIVED
    })
    expect(await slugs()).toEqual([])
  })

  // USED = modelo que já recebeu peças (lote/entrada o põe nesse estado): é o
  // caso normal de quem tem estoque e DEVE aparecer no catálogo.
  it('modelo USED (já recebeu peças) aparece', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'usado',
      status: ProductModelStatus.USED
    })
    expect(await slugs()).toEqual(['usado'])
  })

  it('categoria inativa esconde seus modelos', async () => {
    const inativa = await addCategory(ds, 'Antiga', CategoryStatus.INACTIVE)
    await addModel(ds, { categoryId: inativa, slug: 'na-inativa' })
    expect(await slugs()).toEqual([])
  })

  it('modelo com várias unidades e imagens aparece uma vez, imagens em ordem', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'multi',
      images: 3,
      units: [
        ProductStatus.IN_STOCK,
        ProductStatus.IN_STOCK,
        ProductStatus.ASSIGNED
      ]
    })
    const { items, total } = await list.execute({ page: 1, limit: 12 })
    expect(total).toBe(1)
    expect(items).toHaveLength(1)
    expect(items[0].images.map((i) => i.url)).toEqual([
      'https://img.example/multi-0.jpg',
      'https://img.example/multi-1.jpg',
      'https://img.example/multi-2.jpg'
    ])
    expect(items[0].available).toBe(true)
  })

  it('devolve o ponto de foco de cada imagem (50/50 por padrão)', async () => {
    await addModel(ds, { categoryId: cat, slug: 'foco', images: 2 })
    await ds.query(
      `UPDATE product_model_images SET focus_x = 20, focus_y = 80 WHERE url = 'https://img.example/foco-1.jpg'`
    )
    const { items } = await list.execute({ page: 1, limit: 12 })
    expect(items[0].images.map((i) => [i.focusX, i.focusY])).toEqual([
      [50, 50],
      [20, 80]
    ])
  })

  it('ordena por destaque, ordem manual e publicação mais recente', async () => {
    await addModel(ds, { categoryId: cat, slug: 'c', sortOrder: 2 })
    await addModel(ds, { categoryId: cat, slug: 'b', sortOrder: 1 })
    await addModel(ds, {
      categoryId: cat,
      slug: 'a-velho',
      sortOrder: 1,
      publishedAt: new Date('2019-01-01T00:00:00Z')
    })
    await addModel(ds, {
      categoryId: cat,
      slug: 'z-destaque',
      featured: true,
      sortOrder: 9
    })
    expect(await slugs()).toEqual(['z-destaque', 'b', 'a-velho', 'c'])
  })

  it('pagina e informa total, page e limit', async () => {
    for (let i = 0; i < 5; i++) {
      await addModel(ds, { categoryId: cat, slug: `m${i}`, sortOrder: i })
    }
    const p2 = await list.execute({ page: 2, limit: 2 })
    expect(p2.items.map((i) => i.slug)).toEqual(['m2', 'm3'])
    expect(p2).toMatchObject({ total: 5, page: 2, limit: 2 })
  })

  it('filtra por categoria (id)', async () => {
    const outra = await addCategory(ds, 'Colares')
    await addModel(ds, { categoryId: cat, slug: 'brinco' })
    await addModel(ds, { categoryId: outra, slug: 'colar' })
    expect(await slugs({ category: outra })).toEqual(['colar'])
  })

  it('busca por nome ou descrição, sem diferenciar maiúsculas', async () => {
    await addModel(ds, { categoryId: cat, slug: 'p', name: 'Brinco Pérola' })
    await addModel(ds, {
      categoryId: cat,
      slug: 'd',
      name: 'Argola',
      description: 'com PEROLA cultivada'
    })
    await addModel(ds, { categoryId: cat, slug: 'x', name: 'Anel' })
    expect(await slugs({ q: 'pérola' })).toEqual(['p'])
    expect(await slugs({ q: 'perola' })).toEqual(['d'])
  })

  it('escapa \\, % e _ (o pg-mem não honra o escape do ILIKE; validado no Postgres real)', () => {
    expect(escapeLike('100%')).toBe('100\\%')
    expect(escapeLike('a_b')).toBe('a\\_b')
    expect(escapeLike('a\\b')).toBe('a\\\\b')
    expect(escapeLike('perola')).toBe('perola')
  })

  it('texto com aspas/SQL na busca é só parâmetro (não casa nem quebra)', async () => {
    await addModel(ds, { categoryId: cat, slug: 'x', name: 'Anel' })
    expect(await slugs({ q: "x' OR 1=1 --" })).toEqual([])
  })

  it('destaques: só visíveis e marcados, respeitando o limite', async () => {
    await addModel(ds, {
      categoryId: cat,
      slug: 'f1',
      featured: true,
      sortOrder: 1
    })
    await addModel(ds, {
      categoryId: cat,
      slug: 'f2',
      featured: true,
      sortOrder: 2
    })
    await addModel(ds, { categoryId: cat, slug: 'normal' })
    await addModel(ds, {
      categoryId: cat,
      slug: 'f-oculto',
      featured: true,
      publishedAt: null
    })
    expect((await featured.execute({ limit: 8 })).map((i) => i.slug)).toEqual([
      'f1',
      'f2'
    ])
    expect(await featured.execute({ limit: 1 })).toHaveLength(1)
  })

  it('detalhe por slug: devolve visível e 404 para o resto', async () => {
    await addModel(ds, { categoryId: cat, slug: 'ok' })
    await addModel(ds, { categoryId: cat, slug: 'oculto', publishedAt: null })
    expect((await getOne.execute('ok')).slug).toBe('ok')
    await expect(getOne.execute('oculto')).rejects.toMatchObject({
      status: 404
    })
    await expect(getOne.execute('nao-existe')).rejects.toMatchObject({
      status: 404
    })
  })

  it('categorias: só as com ao menos um modelo visível', async () => {
    await addCategory(ds, 'Vazia')
    const soOculto = await addCategory(ds, 'Só rascunho')
    const cheia = await addCategory(ds, 'Cheia')
    await addModel(ds, { categoryId: soOculto, slug: 'r', publishedAt: null })
    await addModel(ds, { categoryId: cheia, slug: 'v1' })
    await addModel(ds, { categoryId: cheia, slug: 'v2' })
    const out = await categories.execute()
    expect(out.map((c) => c.name)).toEqual(['Cheia'])
  })
})

describe('validação da query pública', () => {
  const run = async (plain: Record<string, unknown>) => {
    const dto = plainToInstance(CatalogQueryDto, plain)
    return { dto, errors: (await validate(dto)).map((e) => e.property) }
  }

  it('aplica padrões page=1 e limit=12', async () => {
    const { dto, errors } = await run({})
    expect(errors).toEqual([])
    expect(dto.page).toBe(1)
    expect(dto.limit).toBe(12)
  })

  it('limit máximo 48, mínimo 1; page mínima 1', async () => {
    expect((await run({ limit: '49' })).errors).toContain('limit')
    expect((await run({ limit: '0' })).errors).toContain('limit')
    expect((await run({ page: '0' })).errors).toContain('page')
    expect((await run({ limit: '48', page: '3' })).errors).toEqual([])
  })

  it('q aceita até 80 caracteres e category precisa ser uuid', async () => {
    expect((await run({ q: 'a'.repeat(81) })).errors).toContain('q')
    expect((await run({ q: 'a'.repeat(80) })).errors).toEqual([])
    expect((await run({ category: 'nao-uuid' })).errors).toContain('category')
  })
})
