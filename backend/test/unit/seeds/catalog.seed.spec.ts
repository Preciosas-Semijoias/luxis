import { UUID } from 'crypto'
import {
  buildCatalogSample,
  expectedVisibleNames,
  seedCatalog
} from '@/shared/infra/database/seeds/catalog.seed'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'

describe('amostra de catálogo do seed (1.9)', () => {
  const sample = buildCatalogSample()

  it('cobre cada caso de visibilidade', () => {
    const count = (c: string) => sample.filter((i) => i.case === c).length
    expect(count('visible')).toBeGreaterThanOrEqual(6)
    expect(count('scheduled')).toBe(1)
    expect(count('unpublished')).toBe(1)
    expect(count('out-of-stock')).toBe(1)
  })

  it('3 a 4 destaques, todos visíveis, e ordem manual definida', () => {
    const featured = sample.filter((i) => i.featured)
    expect(featured.length).toBeGreaterThanOrEqual(3)
    expect(featured.length).toBeLessThanOrEqual(4)
    expect(featured.every((i) => i.case === 'visible')).toBe(true)
    expect(new Set(featured.map((i) => i.sortOrder)).size).toBe(featured.length)
  })

  it('datas coerentes com o caso', () => {
    for (const i of sample) {
      if (i.case === 'scheduled')
        expect(i.publishedOffsetDays).toBeGreaterThan(0)
      else if (i.case === 'unpublished')
        expect(i.publishedOffsetDays).toBeNull()
      else expect(i.publishedOffsetDays).toBeLessThan(0)
    }
  })

  it('galerias de 1 a 3 imagens com URLs absolutas válidas e alt', () => {
    for (const i of sample) {
      expect(i.images.length).toBeGreaterThanOrEqual(1)
      expect(i.images.length).toBeLessThanOrEqual(3)
      for (const img of i.images) {
        expect(img.url).toMatch(/^https:\/\/picsum\.photos\/seed\//)
        expect(() => new ImageURL(img.url)).not.toThrow()
        expect(img.alt.length).toBeGreaterThan(0)
        expect(img.alt.length).toBeLessThanOrEqual(200)
      }
    }
  })

  it('nomes únicos e geradores de slug distintos', () => {
    const names = sample.map((i) => i.name)
    expect(new Set(names).size).toBe(names.length)
    const slugs = names.map((n) => Slug.fromText(n).getValue())
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('o modelo esgotado traz dados para ser criado', () => {
    const oos = sample.find((i) => i.case === 'out-of-stock')
    expect(oos?.create?.suggestedPrice).toMatch(/^\d+\.\d{2}$/)
  })

  it('expectedVisibleNames lista só os visíveis', () => {
    expect(expectedVisibleNames()).toEqual(
      sample.filter((i) => i.case === 'visible').map((i) => i.name)
    )
  })
})

describe('seedCatalog (repositório em memória)', () => {
  const makeEnv = () => {
    const store = new Map<UUID, ProductModel>()
    const repository = {
      findById: async (id: UUID) => store.get(id) ?? null,
      create: async (m: ProductModel) => {
        store.set(m.id, m)
        return m
      },
      update: async (m: ProductModel) => {
        store.set(m.id, m)
        return m
      },
      existsBySlug: async (slug: string, ignoreId?: UUID) =>
        [...store.values()].some(
          (m) => m.slug?.getValue() === slug && m.id !== ignoreId
        )
    }
    // `ds.query` resolve o modelo pelo nome, como o SELECT real
    const ds = {
      query: async (sql: string, [arg]: [string]) =>
        sql.includes('FROM products')
          ? [{ n: '1' }]
          : [...store.values()]
              .filter((m) => m.name.getValue() === arg)
              .map((m) => ({ id: m.id }))
    }
    return { store, repository, ds }
  }

  const preload = (store: Map<UUID, ProductModel>) => {
    // modelos "dos lotes": já existem, com slug e foto, sem publicação
    for (const def of buildCatalogSample().filter((i) => !i.create)) {
      const m = new ProductModel(
        crypto.randomUUID(),
        new ModelName(def.name),
        crypto.randomUUID(),
        new Currency('10.00'),
        ProductModelStatus.ACTIVE,
        undefined,
        undefined,
        Slug.fromText(def.name)
      )
      store.set(m.id, m)
    }
  }

  it('aplica o estado e é idempotente', async () => {
    const { store, repository, ds } = makeEnv()
    preload(store)
    const ctx = {
      ds: ds as never,
      repository: repository as never,
      categoryIds: [0, 1, 2, 3].map(() => crypto.randomUUID() as UUID),
      now: new Date('2026-12-04T12:00:00Z')
    }
    await seedCatalog(ctx)
    const snapshot = () =>
      [...store.values()]
        .map((m) => ({
          name: m.name.getValue(),
          slug: m.slug?.getValue(),
          publishedAt: m.publishedAt?.toISOString() ?? null,
          featured: m.isFeatured,
          sort: m.sortOrder,
          images: m.images.map((i) => `${i.position}:${i.url}`)
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    const first = snapshot()
    expect(first).toHaveLength(buildCatalogSample().length)

    await seedCatalog(ctx)
    expect(snapshot()).toEqual(first)

    const gargantilha = [...store.values()].find(
      (m) => m.name.getValue() === 'Gargantilha Lua Cheia'
    )
    expect(gargantilha?.slug?.getValue()).toBe('gargantilha-lua-cheia')
    expect(gargantilha?.isPublished).toBe(true)
    expect(first.filter((m) => m.featured)).toHaveLength(4)
    expect(first.filter((m) => m.publishedAt === null)).toHaveLength(1)
  })

  it('falha com mensagem clara se um modelo esperado não existe', async () => {
    const { repository, ds } = makeEnv()
    await expect(
      seedCatalog({
        ds: ds as never,
        repository: repository as never,
        categoryIds: []
      })
    ).rejects.toThrow(/não existe/)
  })
})
