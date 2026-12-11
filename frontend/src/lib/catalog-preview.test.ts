import { describe, expect, it } from 'vitest'
import type { Category, ProductModel } from '@/lib/api-types'
import {
  buildSitePreview,
  CATALOG_PAGE_SIZE,
  catalogPageOf,
  HOME_FEATURED_LIMIT,
  homeFeatured,
  neighborInGroup,
  reorderGroup,
  siteCategories
} from './catalog-preview'

const NOW = new Date('2026-06-01T12:00:00Z')
const PAST = '2026-01-01T10:00:00.000Z'
const FUTURE = '2026-07-01T10:00:00.000Z'

const cat = (
  id: string,
  name: string,
  status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'
) => ({ id, name: { value: name }, status }) as Category

const categories = [
  cat('c1', 'Anéis'),
  cat('c2', 'Colares'),
  cat('c3', 'Antigos', 'INACTIVE')
]

const model = (over: Partial<ProductModel> & { id: string }): ProductModel =>
  ({
    name: { value: `Peça ${over.id}` },
    slug: over.id,
    categoryId: 'c1',
    suggestedPrice: { value: '89.9' },
    status: 'ACTIVE',
    publishedAt: PAST,
    isFeatured: false,
    sortOrder: 0,
    images: [{ url: `https://x/${over.id}.jpg` }],
    ...over
  }) as ProductModel

const stock = (...ids: string[]) =>
  ids.map((modelId) => ({ modelId, status: 'IN_STOCK', count: 1 }))

const idsOf = (list: { id: string }[]) => list.map((i) => i.id)

describe('preço promocional (promotion da listagem)', () => {
  const build = (promotion: unknown) =>
    buildSitePreview({
      models: [model({ id: 'a', promotion } as never)],
      categories,
      summary: stock('a'),
      now: NOW
    }).visible[0]
  const live = {
    price: '59.9',
    endsAt: '2026-07-01T00:00:00.000Z',
    remaining: 3
  }

  it('promoção vigente vira promotionPrice com 2 casas', () => {
    expect(build(live).promotionPrice).toBe('59.90')
    expect(build({ ...live, remaining: null }).promotionPrice).toBe('59.90')
  })

  it.each([
    ['sem promoção', null],
    ['ausente', undefined],
    ['esgotada', { ...live, remaining: 0 }],
    ['vencida', { ...live, endsAt: '2026-05-01T00:00:00.000Z' }]
  ])('%s: sem promotionPrice (regra do site)', (_n, promotion) => {
    expect(build(promotion).promotionPrice ?? null).toBeNull()
  })
})

describe('visibilidade (mesmas regras do site)', () => {
  it('modelo completo aparece, com preço, categoria e fotos', () => {
    const { visible, hidden } = buildSitePreview({
      models: [model({ id: 'a', description: { value: 'Bonito' } })],
      categories,
      summary: stock('a'),
      now: NOW
    })
    expect(hidden).toEqual([])
    expect(visible).toHaveLength(1)
    expect(visible[0]).toMatchObject({
      id: 'a',
      slug: 'a',
      price: '89.90',
      categoryName: 'Anéis',
      description: 'Bonito',
      featured: false
    })
    expect(visible[0].images).toHaveLength(1)
  })

  it.each([
    ['rascunho', { publishedAt: null }, [{ code: 'draft' }]],
    [
      'agendado',
      { publishedAt: FUTURE },
      [{ code: 'scheduled', date: FUTURE }]
    ],
    ['arquivado', { status: 'ARCHIVED' }, [{ code: 'archived' }]],
    ['categoria inativa', { categoryId: 'c3' }, [{ code: 'categoryInactive' }]],
    [
      'categoria inexistente',
      { categoryId: 'zz' },
      [{ code: 'categoryInactive' }]
    ],
    ['sem foto', { images: [] }, [{ code: 'noPhoto' }]]
  ] as const)('fora do site: %s', (_nome, over, reasons) => {
    const { visible, hidden } = buildSitePreview({
      models: [model({ id: 'a', ...(over as object) })],
      categories,
      summary: stock('a'),
      now: NOW
    })
    expect(visible).toEqual([])
    expect(hidden[0].reasons).toEqual(reasons)
  })

  it('sem peça disponível (só vendida ou sem unidades) fica de fora', () => {
    const { visible, hidden } = buildSitePreview({
      models: [model({ id: 'a' }), model({ id: 'b' })],
      categories,
      summary: [{ modelId: 'a', status: 'SOLD', count: 4 }],
      now: NOW
    })
    expect(visible).toEqual([])
    expect(hidden.map((h) => h.reasons)).toEqual([
      [{ code: 'noStock' }],
      [{ code: 'noStock' }]
    ])
  })

  it('peça atribuída a revendedora (ASSIGNED) conta como disponível; USED aparece', () => {
    const { visible } = buildSitePreview({
      models: [model({ id: 'a', status: 'USED' })],
      categories,
      summary: [{ modelId: 'a', status: 'ASSIGNED', count: 1 }],
      now: NOW
    })
    expect(idsOf(visible)).toEqual(['a'])
  })

  it('publicado exatamente agora já aparece (publishedAt <= agora)', () => {
    const { visible } = buildSitePreview({
      models: [model({ id: 'a', publishedAt: NOW.toISOString() })],
      categories,
      summary: stock('a'),
      now: NOW
    })
    expect(idsOf(visible)).toEqual(['a'])
  })

  it('junta todos os motivos, na ordem de importância', () => {
    const { hidden } = buildSitePreview({
      models: [
        model({
          id: 'a',
          publishedAt: null,
          images: [],
          categoryId: 'c3',
          status: 'ARCHIVED'
        })
      ],
      categories,
      summary: [],
      now: NOW
    })
    expect(hidden[0].reasons.map((r) => r.code)).toEqual([
      'archived',
      'draft',
      'categoryInactive',
      'noPhoto',
      'noStock'
    ])
  })
})

describe('ordem (destaque, ordem manual, publicação recente, slug)', () => {
  it('destaque primeiro; depois sortOrder; depois publicação mais recente; depois slug', () => {
    const { visible } = buildSitePreview({
      models: [
        model({ id: 'n3', sortOrder: 2 }),
        model({ id: 'n1', sortOrder: 1, publishedAt: '2026-02-01T00:00:00Z' }),
        model({ id: 'n1b', sortOrder: 1, publishedAt: '2026-03-01T00:00:00Z' }),
        model({ id: 'f2', isFeatured: true, sortOrder: 9 }),
        model({ id: 'f1', isFeatured: true, sortOrder: 3 }),
        model({ id: 'z', sortOrder: 5, slug: 'zeta' }),
        model({ id: 'y', sortOrder: 5, slug: 'alfa' })
      ],
      categories,
      summary: stock('n3', 'n1', 'n1b', 'f2', 'f1', 'z', 'y'),
      now: NOW
    })
    // destaques f1 (3) f2 (9); depois 1: n1b (mais recente) n1; 2: n3; 5: y (alfa) z (zeta)
    expect(idsOf(visible)).toEqual(['f1', 'f2', 'n1b', 'n1', 'n3', 'y', 'z'])
  })
})

describe('home: destaques com limite', () => {
  const featuredModels = Array.from({ length: 6 }, (_, i) =>
    model({ id: `f${i}`, isFeatured: true, sortOrder: i })
  )
  const base = buildSitePreview({
    models: [...featuredModels, model({ id: 'plain' })],
    categories,
    summary: stock('plain', ...featuredModels.map((m) => m.id)),
    now: NOW
  })

  it('usa o limite de 4 da home e conta quantos ficam de fora', () => {
    expect(HOME_FEATURED_LIMIT).toBe(4)
    const home = homeFeatured(base.visible)
    expect(idsOf(home.shown)).toEqual(['f0', 'f1', 'f2', 'f3'])
    expect(home.overflow).toBe(2)
    expect(home.total).toBe(6)
  })

  it('só destaques visíveis entram (peça sem foto em destaque não conta)', () => {
    const { visible } = buildSitePreview({
      models: [
        model({ id: 'ok', isFeatured: true }),
        model({ id: 'semfoto', isFeatured: true, images: [] })
      ],
      categories,
      summary: stock('ok', 'semfoto'),
      now: NOW
    })
    const home = homeFeatured(visible)
    expect(idsOf(home.shown)).toEqual(['ok'])
    expect(home.overflow).toBe(0)
  })
})

describe('catálogo: filtro, busca e paginação de 12', () => {
  const models = [
    ...Array.from({ length: 14 }, (_, i) =>
      model({
        id: `a${String(i).padStart(2, '0')}`,
        name: { value: i === 3 ? 'Anel de Prata' : `Anel ${i}` },
        sortOrder: i,
        description: i === 5 ? { value: 'Banhado a ouro' } : undefined
      })
    ),
    model({ id: 'col', categoryId: 'c2', name: { value: 'Colar 100%' } })
  ]
  const { visible } = buildSitePreview({
    models,
    categories,
    summary: stock(...models.map((m) => m.id)),
    now: NOW
  })

  it('pagina de 12 em 12', () => {
    expect(CATALOG_PAGE_SIZE).toBe(12)
    const p1 = catalogPageOf(visible, { page: 1 })
    expect(p1.items).toHaveLength(12)
    expect(p1.total).toBe(15)
    expect(p1.pages).toBe(2)
    const p2 = catalogPageOf(visible, { page: 2 })
    expect(p2.items).toHaveLength(3)
    // página fora do intervalo vira a última
    expect(catalogPageOf(visible, { page: 9 }).page).toBe(2)
    expect(catalogPageOf(visible, { page: 0 }).page).toBe(1)
  })

  it('filtra por categoria', () => {
    const r = catalogPageOf(visible, { categoryId: 'c2' })
    expect(idsOf(r.items)).toEqual(['col'])
  })

  it('busca no nome e na descrição, sem diferenciar maiúsculas', () => {
    expect(idsOf(catalogPageOf(visible, { q: 'PRATA' }).items)).toEqual(['a03'])
    expect(idsOf(catalogPageOf(visible, { q: 'ouro' }).items)).toEqual(['a05'])
  })

  it('curingas do LIKE são texto literal (100% e _)', () => {
    expect(idsOf(catalogPageOf(visible, { q: '100%' }).items)).toEqual(['col'])
    expect(catalogPageOf(visible, { q: '_' }).total).toBe(0)
  })

  it('busca é aparada e limitada a 80 caracteres', () => {
    expect(idsOf(catalogPageOf(visible, { q: '  prata  ' }).items)).toEqual([
      'a03'
    ])
    // 'prata' + 100 'x' é cortado em 80 caracteres e não casa com nada
    expect(catalogPageOf(visible, { q: `prata${'x'.repeat(100)}` }).total).toBe(
      0
    )
  })

  it('lista só categorias com peça visível, por nome', () => {
    expect(siteCategories(visible).map((c) => c.name)).toEqual([
      'Anéis',
      'Colares'
    ])
    expect(siteCategories([])).toEqual([])
  })
})

describe('reordenação', () => {
  const group = [
    { id: 'a', sortOrder: 0 },
    { id: 'b', sortOrder: 0 },
    { id: 'c', sortOrder: 0 },
    { id: 'd', sortOrder: 7 }
  ]

  it('mover antes/depois renumera 1..n e só devolve o que mudou', () => {
    // d antes de b => a, d, b, c
    expect(reorderGroup(group, 'd', 'b', 'before')).toEqual([
      { id: 'a', sortOrder: 1 },
      { id: 'd', sortOrder: 2 },
      { id: 'b', sortOrder: 3 },
      { id: 'c', sortOrder: 4 }
    ])
    // a depois de c => b, c, a, d
    const after = reorderGroup(group, 'a', 'c', 'after')
    expect(after.find((c) => c.id === 'a')?.sortOrder).toBe(3)
    expect(after.find((c) => c.id === 'b')?.sortOrder).toBe(1)
    expect(after.find((c) => c.id === 'c')?.sortOrder).toBe(2)
  })

  it('não devolve alteração para quem já está no valor certo', () => {
    const ordered = [
      { id: 'a', sortOrder: 1 },
      { id: 'b', sortOrder: 2 },
      { id: 'c', sortOrder: 3 }
    ]
    // trocar b e c: só b e c mudam
    expect(reorderGroup(ordered, 'c', 'b', 'before')).toEqual([
      { id: 'c', sortOrder: 2 },
      { id: 'b', sortOrder: 3 }
    ])
    // mover para onde já está: nada
    expect(reorderGroup(ordered, 'b', 'a', 'after')).toEqual([])
    expect(reorderGroup(ordered, 'b', 'b', 'before')).toEqual([])
    expect(reorderGroup(ordered, 'x', 'a', 'before')).toEqual([])
  })

  it('vizinho: só dentro do mesmo grupo (destaque x demais)', () => {
    const { visible } = buildSitePreview({
      models: [
        model({ id: 'f1', isFeatured: true, sortOrder: 1 }),
        model({ id: 'f2', isFeatured: true, sortOrder: 2 }),
        model({ id: 'n1', sortOrder: 1 })
      ],
      categories,
      summary: stock('f1', 'f2', 'n1'),
      now: NOW
    })
    expect(neighborInGroup(visible, 'f1', 'next')).toBe('f2')
    expect(neighborInGroup(visible, 'f2', 'next')).toBeNull()
    expect(neighborInGroup(visible, 'n1', 'previous')).toBeNull()
    expect(neighborInGroup(visible, 'f2', 'previous')).toBe('f1')
    expect(neighborInGroup(visible, 'nada', 'next')).toBeNull()
  })
})
