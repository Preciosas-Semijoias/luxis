/**
 * Amostra de CATÁLOGO para desenvolvimento (tarefa 1.9).
 *
 * Roda ao fim do `seed:dev`: publica alguns dos modelos curados (criados
 * pelos lotes do `main.seed.ts`) e cria um modelo sem estoque, para o site
 * mostrar um catálogo pronto e exercitar cada filtro de visibilidade:
 *   - publicados no passado, com estoque (aparecem; 4 destacados);
 *   - publicação futura (agendado: não aparece ainda);
 *   - com galeria mas NÃO publicado (não aparece);
 *   - publicado e sem nenhuma peça (não aparece).
 *
 * Idempotente: procura o modelo pelo nome, reaproveita se já existir e
 * reaplica o mesmo estado (galeria, publicação, destaque, ordem). O slug vem
 * do mesmo mecanismo do domínio (`generateUniqueSlug`/`Slug`).
 * `site_settings` não é tocado aqui (o `main.seed.ts` só garante a linha).
 *
 * As imagens são placeholders públicos e sem texto (fotos do picsum.photos): o backend
 * não serve os arquivos do site. As fotos reais da marca (H6) substituem.
 */
import { DataSource } from 'typeorm'
import { UUID } from 'crypto'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { generateUniqueSlug } from '@/modules/product-model/domain/services/generate-unique-slug'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'

export type CatalogCase =
  | 'visible'
  | 'scheduled'
  | 'unpublished'
  | 'out-of-stock'

export interface CatalogSampleItem {
  name: string
  /** Índice da categoria em `CATEGORIES` (só usado se o modelo for criado aqui). */
  categoryIndex: number
  /** Só para modelos criados pela amostra (os demais já existem pelos lotes). */
  create?: { suggestedPrice: string; description: string }
  case: CatalogCase
  /** Dias relativos a "agora": negativo = passado, positivo = futuro. */
  publishedOffsetDays: number | null
  featured: boolean
  sortOrder: number
  /** 1 a 3 imagens; a primeira é a foto principal. */
  images: { url: string; alt: string }[]
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Foto placeholder sem texto e estável (JPG 800x800 do picsum.photos; a mesma semente dá sempre a mesma foto). */
export const placeholderUrl = (label: string): string =>
  `https://picsum.photos/seed/${encodeURIComponent(label).replace(/%20/g, '-')}/800/800.jpg`

const gallery = (name: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    url: placeholderUrl(`${name} ${i + 1}`),
    alt: `${name} (imagem ilustrativa ${i + 1} de ${count})`
  }))

const item = (
  name: string,
  categoryIndex: number,
  images: number,
  c: Partial<CatalogSampleItem> = {}
): CatalogSampleItem => ({
  name,
  categoryIndex,
  case: 'visible',
  publishedOffsetDays: -30,
  featured: false,
  sortOrder: 100,
  ...c,
  images: gallery(name, images)
})

/**
 * Definição pura da amostra (sem banco). Os nomes batem com os modelos dos
 * lotes de `main.seed.ts`; só "Gargantilha Lua Cheia" é criada aqui.
 */
export function buildCatalogSample(): CatalogSampleItem[] {
  return [
    // destaques: modelos dos lotes mais novos (estoque que sobra às vendas do seed)
    item('Anel Ajustável Flor', 2, 3, {
      publishedOffsetDays: -60,
      featured: true,
      sortOrder: 1
    }),
    item('Brinco Gota Cristal', 0, 2, {
      publishedOffsetDays: -45,
      featured: true,
      sortOrder: 2
    }),
    item('Colar Coração Vazado', 1, 2, {
      publishedOffsetDays: -30,
      featured: true,
      sortOrder: 3
    }),
    item('Pulseira Veneziana', 3, 1, {
      publishedOffsetDays: -20,
      featured: true,
      sortOrder: 4
    }),
    item('Brinco Argola Dourada', 0, 2, {
      publishedOffsetDays: -15,
      sortOrder: 10
    }),
    item('Colar Ponto de Luz', 1, 1, {
      publishedOffsetDays: -10,
      sortOrder: 20
    }),
    item('Pulseira Riviera', 3, 3, {
      publishedOffsetDays: -5,
      sortOrder: 30
    }),
    item('Anel Navete Cravejado', 2, 1, {
      publishedOffsetDays: -2,
      sortOrder: 40
    }),
    // agendado para o futuro: ainda não aparece
    item('Brinco Pérola Cultivada', 0, 2, {
      case: 'scheduled',
      publishedOffsetDays: 14
    }),
    // tem galeria, mas não foi publicado
    item('Colar Medalha Nossa Senhora', 1, 2, {
      case: 'unpublished',
      publishedOffsetDays: null
    }),
    // publicado, mas sem nenhuma peça (modelo criado só para a amostra)
    item('Gargantilha Lua Cheia', 1, 1, {
      case: 'out-of-stock',
      publishedOffsetDays: -7,
      sortOrder: 50,
      create: {
        suggestedPrice: '119.90',
        description: 'Gargantilha delicada de exemplo, sem estoque.'
      }
    })
  ]
}

/** Nomes que o catálogo público deve listar depois da amostra. */
export const expectedVisibleNames = (): string[] =>
  buildCatalogSample()
    .filter((i) => i.case === 'visible')
    .map((i) => i.name)

export interface CatalogSeedContext {
  ds: DataSource
  repository: ProductModelRepository
  /** Ids das categorias criadas pelo seed, na ordem de `CATEGORIES`. */
  categoryIds: UUID[]
  now?: Date
}

/** Aplica a amostra; seguro para rodar mais de uma vez. */
export async function seedCatalog(ctx: CatalogSeedContext): Promise<void> {
  const now = ctx.now ?? new Date()
  for (const def of buildCatalogSample()) {
    const rows: { id: UUID }[] = await ctx.ds.query(
      `SELECT id FROM product_models WHERE name = $1`,
      [def.name]
    )
    let model: ProductModel | null = rows[0]
      ? await ctx.repository.findById(rows[0].id)
      : null

    if (!model) {
      if (!def.create) {
        throw new Error(
          `Seed do catálogo: modelo "${def.name}" não existe (lotes do seed mudaram?)`
        )
      }
      model = await ctx.repository.create(
        new ProductModel(
          crypto.randomUUID(),
          new ModelName(def.name),
          ctx.categoryIds[def.categoryIndex],
          new Currency(def.create.suggestedPrice),
          ProductModelStatus.ACTIVE,
          new Description(def.create.description),
          new ImageURL(def.images[0].url),
          await generateUniqueSlug(def.name, ctx.repository)
        )
      )
    }

    // reaplica o estado; despublica antes de trocar a galeria (regra do domínio)
    model.unpublish()
    model.setImages(def.images)
    if (def.publishedOffsetDays !== null) {
      model.publish(new Date(now.getTime() + def.publishedOffsetDays * DAY_MS))
    }
    if (def.featured) model.feature()
    else model.unfeature()
    model.setSortOrder(def.sortOrder)
    await ctx.repository.update(model)

    // aviso (não erro): modelo "visível" sem peça disponível some do catálogo
    if (def.case === 'visible') {
      const [{ n }]: { n: string }[] = await ctx.ds.query(
        `SELECT count(*) AS n FROM products WHERE model_id = $1 AND status IN ('IN_STOCK', 'ASSIGNED')`,
        [model.id]
      )
      if (Number(n) === 0) {
        console.warn(
          `Seed do catálogo: "${def.name}" está publicado mas sem peça disponível (não aparecerá no site).`
        )
      }
    }
  }
}
