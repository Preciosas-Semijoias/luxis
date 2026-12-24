import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { UUID } from 'crypto'
import { type DataSource, In, type SelectQueryBuilder } from 'typeorm'
import {
  CatalogCategoryRow,
  CatalogItemRow,
  CatalogListFilter,
  CatalogQueryRepository,
  ModelPriceRow
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CategoryStatus } from '@/modules/category/domain/enums/category.enum'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import {
  geoParams,
  HAVERSINE_KM_SQL,
  RESELLER_IN_BOX_SQL
} from '@/shared/infra/persistence/typeorm/geo-sql'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'

/**
 * Unidades que contam como "disponível" para o site: em estoque (IN_STOCK) ou
 * atribuída a revendedora e ainda não vendida (ASSIGNED). SOLD fica de fora.
 */
export const CATALOG_AVAILABLE_STATUSES = [
  ProductStatus.IN_STOCK,
  ProductStatus.ASSIGNED
]

/** Estados de modelo que o site pode mostrar (ARCHIVED fica de fora). */
export const CATALOG_VISIBLE_MODEL_STATUSES = [
  ProductModelStatus.ACTIVE,
  ProductModelStatus.USED
]

/** Limite de segurança para a rota de categorias (nunca lista inteira). */
const MAX_CATEGORIES = 100

/** Escapa curingas do LIKE (\, % e _) para a busca virar texto literal. */
export const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/g, (c) => `\\${c}`)

interface RawItem {
  slug: string
  name: string
  description: string | null
  suggested_price: string
  category_id: string
  category_name: string
  featured: boolean
  model_id: string
}

interface RawPrice {
  model_id: string
  category_id: string
  suggested_price: string
}

/**
 * Leitura do catálogo público via QueryBuilder com SELECT explícito: só
 * colunas que podem ficar públicas. O id do modelo é usado internamente
 * para buscar as imagens e não sai daqui.
 */
@Injectable()
export class CatalogTypeOrmQueryRepository implements CatalogQueryRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * `now` vai como parâmetro (o mesmo driver que grava published_at serializa
   * o Date), evitando ambiguidade de fuso entre timestamp e NOW().
   */
  /**
   * Regra única de visibilidade, compartilhada por todas as rotas. Imagem e
   * unidade disponível usam IN (semi-join) em vez de EXISTS correlacionado:
   * o plano no Postgres é o mesmo e roda também no pg-mem dos testes.
   */
  private visibleModels(
    resellerId?: UUID
  ): SelectQueryBuilder<ProductModelTypeOrmEntity> {
    const qb = this.dataSource
      .createQueryBuilder()
      .from(ProductModelTypeOrmEntity, 'pm')
      .innerJoin(CategoryTypeOrmEntity, 'c', 'c.id = pm.category_id')
      // NULL <= :now é NULL (falso): o IS NOT NULL é implícito e o Postgres ainda
      // casa o índice parcial IDX_product_models_published_at.
      .where('pm.published_at <= :now', { now: new Date() })
      // USED = modelo que já recebeu peças (o estado normal de quem tem estoque);
      // só ARCHIVED sai do catálogo.
      .andWhere('pm.status IN (:...modelStatuses)', {
        modelStatuses: CATALOG_VISIBLE_MODEL_STATUSES
      })
      .andWhere('c.status = :categoryStatus', {
        categoryStatus: CategoryStatus.ACTIVE
      })
      .andWhere(
        'pm.id IN (SELECT i.product_model_id FROM product_model_images i)'
      )
      .andWhere(
        'pm.id IN (SELECT p.model_id FROM products p WHERE p.status IN (:...availableStatuses))',
        { availableStatuses: CATALOG_AVAILABLE_STATUSES }
      )
    // Link da revendedora: além da regra geral, uma unidade com ela.
    if (resellerId) {
      qb.andWhere(
        `pm.id IN (SELECT rp.model_id FROM inventory_products ip
           JOIN products rp ON rp.id = ip.product_id
          WHERE ip.reseller_id = :resellerId AND rp.status = :assigned)`,
        { resellerId, assigned: ProductStatus.ASSIGNED }
      )
    }
    return qb
  }

  private selectItem(qb: SelectQueryBuilder<ProductModelTypeOrmEntity>) {
    return qb
      .select('pm.id', 'model_id')
      .addSelect('pm.slug', 'slug')
      .addSelect('pm.name', 'name')
      .addSelect('pm.description', 'description')
      .addSelect('pm.suggested_price', 'suggested_price')
      .addSelect('pm.is_featured', 'featured')
      .addSelect('c.id', 'category_id')
      .addSelect('c.name', 'category_name')
  }

  private order(qb: SelectQueryBuilder<ProductModelTypeOrmEntity>) {
    return qb
      .orderBy('pm.is_featured', 'DESC')
      .addOrderBy('pm.sort_order', 'ASC')
      .addOrderBy('pm.published_at', 'DESC')
      .addOrderBy('pm.slug', 'ASC')
  }

  /** Anexa as imagens (ordenadas) em uma única consulta extra. */
  private async hydrate(rows: RawItem[]): Promise<CatalogItemRow[]> {
    if (rows.length === 0) return []
    const images = await this.dataSource
      .createQueryBuilder()
      .select('i.product_model_id', 'model_id')
      .addSelect('i.url', 'url')
      .addSelect('i.alt', 'alt')
      .addSelect('i.focus_x', 'focus_x')
      .addSelect('i.focus_y', 'focus_y')
      .from('product_model_images', 'i')
      .where('i.product_model_id IN (:...ids)', {
        ids: rows.map((r) => r.model_id)
      })
      .orderBy('i.position', 'ASC')
      .getRawMany<{
        model_id: string
        url: string
        alt: string | null
        focus_x: number
        focus_y: number
      }>()
    return rows.map((r) => ({
      modelId: r.model_id as UUID,
      slug: r.slug,
      name: r.name,
      description: r.description,
      suggestedPrice: r.suggested_price,
      categoryId: r.category_id,
      categoryName: r.category_name,
      featured: r.featured,
      images: images
        .filter((i) => i.model_id === r.model_id)
        .map((i) => ({
          url: i.url,
          alt: i.alt,
          focusX: Number(i.focus_x),
          focusY: Number(i.focus_y)
        }))
    }))
  }

  async list(
    filter: CatalogListFilter
  ): Promise<{ items: CatalogItemRow[]; total: number }> {
    const qb = this.visibleModels(filter.resellerId)
    if (filter.categoryId) {
      qb.andWhere('pm.category_id = :categoryId', {
        categoryId: filter.categoryId
      })
    }
    if (filter.q) {
      qb.andWhere('(pm.name ILIKE :q OR pm.description ILIKE :q)', {
        q: `%${escapeLike(filter.q)}%`
      })
    }
    if (filter.campaignSlug) {
      // Campanha ativa agora e promoção vigente ligada a ela cujo alvo cobre a
      // peça: por modelo, por categoria ou catálogo todo (mesmos alvos do preço).
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM campaigns cp
            JOIN promotions pr ON pr.campaign_id = cp.id
            JOIN promotion_targets t ON t.promotion_id = pr.id
           WHERE cp.slug = :campaignSlug
             AND cp.archived_at IS NULL
             AND cp.starts_at <= :campaignNow AND cp.ends_at > :campaignNow
             AND pr.ended_at IS NULL
             AND pr.starts_at <= :campaignNow AND pr.ends_at > :campaignNow
             AND (t.product_model_id = pm.id
                  OR t.category_id = pm.category_id
                  OR (t.product_model_id IS NULL AND t.category_id IS NULL)))`,
        {
          campaignSlug: filter.campaignSlug,
          campaignNow: filter.campaignNow ?? new Date()
        }
      )
    }
    const total = await qb.clone().select('COUNT(*)', 'n').getRawOne<{
      n: string
    }>()
    const rows = await this.order(this.selectItem(qb))
      .offset((filter.page - 1) * filter.limit)
      .limit(filter.limit)
      .getRawMany<RawItem>()
    return { items: await this.hydrate(rows), total: Number(total?.n ?? 0) }
  }

  async featured(limit: number): Promise<CatalogItemRow[]> {
    const rows = await this.order(
      this.selectItem(this.visibleModels().andWhere('pm.is_featured = true'))
    )
      .limit(limit)
      .getRawMany<RawItem>()
    return this.hydrate(rows)
  }

  async findBySlug(
    slug: string,
    resellerId?: UUID
  ): Promise<CatalogItemRow | null> {
    const visible = (condition: string, params: Record<string, unknown>) =>
      this.findVisibleBy(condition, params, resellerId)
    const bySlug = await visible('pm.slug = :slug', { slug })
    if (bySlug) return bySlug
    // Link antigo de um modelo unido a outro: resolve para o que sobrou (o item
    // traz o slug canônico, e o site redireciona). Só vale se o sobrevivente
    // estiver visível; o slug vivo sempre tem prioridade (checado acima).
    const merge = await this.dataSource
      .getRepository(ProductModelMergeTypeOrmEntity)
      .findOne({ where: { oldSlug: slug }, order: { mergedAt: 'DESC' } })
    if (merge) {
      return visible('pm.id = :keptId', { keptId: merge.keptId })
    }
    // Slug que o admin trocou depois de publicar: o alias leva ao modelo.
    const renamed = await this.dataSource
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .findOne({ where: { slug } })
    if (!renamed) return null
    return visible('pm.id = :modelId', {
      modelId: renamed.productModelId
    })
  }

  async findByFormerSlugs(
    slugs: string[]
  ): Promise<{ formerSlug: string; row: CatalogItemRow }[]> {
    if (slugs.length === 0) return []
    // Duas consultas curtas (uniões e renomeações) e uma para os itens.
    const merges = await this.dataSource
      .getRepository(ProductModelMergeTypeOrmEntity)
      .find({ where: { oldSlug: In(slugs) }, order: { mergedAt: 'ASC' } })
    const renames = await this.dataSource
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .find({ where: { slug: In(slugs) } })
    const target = new Map<string, UUID>()
    for (const r of renames) target.set(r.slug, r.productModelId)
    for (const m of merges) target.set(m.oldSlug, m.keptId)
    const ids = [...new Set(target.values())]
    if (ids.length === 0) return []
    const rows = await this.hydrate(
      await this.selectItem(
        this.visibleModels().andWhere('pm.id IN (:...ids)', { ids })
      ).getRawMany<RawItem>()
    )
    const byId = new Map(rows.map((r) => [r.modelId, r]))
    const out: { formerSlug: string; row: CatalogItemRow }[] = []
    for (const [formerSlug, id] of target) {
      const row = byId.get(id)
      if (row) out.push({ formerSlug, row })
    }
    return out
  }

  async findBySlugs(slugs: string[]): Promise<CatalogItemRow[]> {
    if (slugs.length === 0) return []
    const rows = await this.selectItem(
      this.visibleModels().andWhere('pm.slug IN (:...slugs)', { slugs })
    ).getRawMany<RawItem>()
    const items = await this.hydrate(rows)
    const order = new Map(slugs.map((s, i) => [s, i]))
    return items.sort(
      (a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)
    )
  }

  private async findVisibleBy(
    condition: string,
    params: Record<string, unknown>,
    resellerId?: UUID
  ): Promise<CatalogItemRow | null> {
    const rows = await this.selectItem(
      this.visibleModels(resellerId).andWhere(condition, params)
    )
      .limit(1)
      .getRawMany<RawItem>()
    return (await this.hydrate(rows))[0] ?? null
  }

  async findVisibleByModelIds(ids: UUID[]): Promise<ModelPriceRow[]> {
    if (ids.length === 0) return []
    return this.toPriceRows(
      await this.visibleModels()
        .andWhere('pm.id IN (:...ids)', { ids })
        .select('pm.id', 'model_id')
        .addSelect('pm.category_id', 'category_id')
        .addSelect('pm.suggested_price', 'suggested_price')
        .getRawMany<RawPrice>()
    )
  }

  async findPricesByModelIds(ids: UUID[]): Promise<ModelPriceRow[]> {
    if (ids.length === 0) return []
    return this.toPriceRows(
      await this.dataSource
        .createQueryBuilder()
        .select('pm.id', 'model_id')
        .addSelect('pm.category_id', 'category_id')
        .addSelect('pm.suggested_price', 'suggested_price')
        .from(ProductModelTypeOrmEntity, 'pm')
        .where('pm.id IN (:...ids)', { ids })
        .getRawMany<RawPrice>()
    )
  }

  async regionStock(
    modelId: UUID,
    at: { lat: number; lng: number },
    radiusKm: number
  ): Promise<number> {
    // Mesmos blocos do roteamento (caixa envolvente + Haversine, revendedora
    // ativa com opt-in e coordenadas): $1..$8 vêm de geoParams.
    const rows: { units: number }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(h.units), 0)::int AS units FROM (
         SELECT u.id, ${HAVERSINE_KM_SQL} AS distance_km
           FROM users u
          WHERE ${RESELLER_IN_BOX_SQL}
       ) near
       CROSS JOIN LATERAL (
         SELECT COUNT(*)::int AS units
           FROM inventory_products ip
           JOIN products p ON p.id = ip.product_id
          WHERE ip.reseller_id = near.id AND p.status = $10 AND p.model_id = $9::uuid
       ) h
       WHERE near.distance_km <= $11::float8`,
      [...geoParams(at, radiusKm), modelId, ProductStatus.ASSIGNED, radiusKm]
    )
    return Number(rows[0]?.units ?? 0)
  }

  private toPriceRows(rows: RawPrice[]): ModelPriceRow[] {
    return rows.map((r) => ({
      modelId: r.model_id as UUID,
      categoryId: r.category_id as UUID,
      suggestedPrice: String(r.suggested_price)
    }))
  }

  async listCategories(resellerId?: UUID): Promise<CatalogCategoryRow[]> {
    const rows = await this.visibleModels(resellerId)
      .select('c.id', 'id')
      .addSelect('c.name', 'name')
      .groupBy('c.id')
      .addGroupBy('c.name')
      .orderBy('c.name', 'ASC')
      .limit(MAX_CATEGORIES)
      .getRawMany<CatalogCategoryRow>()
    return rows.map((r) => ({ id: r.id, name: r.name }))
  }
}
