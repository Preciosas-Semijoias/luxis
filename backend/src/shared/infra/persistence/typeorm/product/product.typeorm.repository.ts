import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, In, SelectQueryBuilder } from 'typeorm'
import { Product } from '@/modules/product/domain/entities/product.entity'
import {
  ProductPage,
  ProductRepository
} from '@/modules/product/domain/repositories/product.repository'
import {
  ProductPageQueryDto,
  ProductSortField
} from '@/modules/product/application/dtos/product-page-query.dto'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductMapper } from '@/shared/infra/persistence/typeorm/product/mappers/product.mapper'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { assertProductEditable } from '@/modules/product/domain/services/product-edit-rules'
import {
  ProductCategorySummaryRowDto,
  ProductSummaryRowDto
} from '@/modules/product/application/dtos/product-summary.dto'
import { UUID } from 'crypto'

/** Colunas permitidas na ordenação (lista branca; nunca texto livre). */
const SORT_COLUMNS: Record<ProductSortField, string> = {
  serialNumber: 'p.serialNumber',
  // A tag é o que vem depois do lote.
  tag: `substr(p.serialNumber, strpos(p.serialNumber, '-') + 1)`,
  status: 'p.status',
  unitCost: 'p.unitCost',
  salePrice: 'p.salePrice',
  modelName: 'm.name',
  arrivalDate: 'b.arrivalDate'
}

@Injectable()
export class ProductTypeOrmRepository implements ProductRepository {
  constructor(
    @InjectRepository(ProductTypeOrmEntity)
    private readonly repository: Repository<ProductTypeOrmEntity>
  ) {}

  async holders(
    ids: UUID[]
  ): Promise<{ productId: string; name: string; since: string }[]> {
    if (ids.length === 0) return []
    return this.repository.query(
      `SELECT DISTINCT ON (h.product_id) h.product_id AS "productId", h.name, h.since
         FROM (
           SELECT pid AS product_id, TRIM(CONCAT(u.name, ' ', u.surname)) AS name, s.created_at AS since
             FROM shipments s
             CROSS JOIN LATERAL unnest(s.product_ids) AS pid
             JOIN users u ON u.id = s.reseller_id
            WHERE s.status <> 'CANCELLED' AND pid = ANY($1::uuid[])
           UNION ALL
           SELECT ti.product_id, TRIM(CONCAT(u.name, ' ', u.surname)), t.transfer_date::timestamp
             FROM transfer_items ti
             JOIN ownership_transfers t ON t.id = ti.transfer_id
             JOIN users u ON u.id = t.to_reseller_id
            WHERE ti.status = 'DONE' AND ti.product_id = ANY($1::uuid[])
         ) h
        ORDER BY h.product_id, h.since DESC`,
      [ids]
    )
  }

  async summarize(scopeIds?: UUID[]): Promise<ProductSummaryRowDto[]> {
    if (scopeIds && scopeIds.length === 0) return []
    const qb = this.repository
      .createQueryBuilder('p')
      .select('p.model_id', 'modelId')
      .addSelect('p.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(p.unit_cost), 0)', 'totalCost')
      .addSelect('COALESCE(SUM(p.sale_price), 0)', 'totalSalePrice')
      .groupBy('p.model_id')
      .addGroupBy('p.status')
    if (scopeIds) qb.where('p.id IN (:...scopeIds)', { scopeIds })
    const rows = await qb.getRawMany<{
      modelId: UUID
      status: string
      count: string
      totalCost: string
      totalSalePrice: string
    }>()
    return rows.map((row) => ({
      modelId: row.modelId,
      status: row.status,
      count: Number(row.count),
      totalCost: Number(row.totalCost).toFixed(2),
      totalSalePrice: Number(row.totalSalePrice).toFixed(2)
    }))
  }

  async summarizeByCategory(
    scopeIds?: UUID[]
  ): Promise<ProductCategorySummaryRowDto[]> {
    if (scopeIds && scopeIds.length === 0) return []
    const qb = this.repository
      .createQueryBuilder('p')
      .innerJoin('product_models', 'm', 'm.id = p.model_id')
      .select('m.category_id', 'categoryId')
      .addSelect('p.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(p.unit_cost), 0)', 'totalCost')
      .addSelect('COALESCE(SUM(p.sale_price), 0)', 'totalSalePrice')
      .groupBy('m.category_id')
      .addGroupBy('p.status')
    if (scopeIds) qb.where('p.id IN (:...scopeIds)', { scopeIds })
    const rows = await qb.getRawMany<{
      categoryId: UUID
      status: string
      count: string
      totalCost: string
      totalSalePrice: string
    }>()
    return rows.map((row) => ({
      categoryId: row.categoryId,
      status: row.status,
      count: Number(row.count),
      totalCost: Number(row.totalCost).toFixed(2),
      totalSalePrice: Number(row.totalSalePrice).toFixed(2)
    }))
  }

  async findPage(
    query: ProductPageQueryDto,
    scopeIds?: UUID[]
  ): Promise<ProductPage> {
    const empty: ProductPage = {
      items: [],
      total: 0,
      statusCounts: {},
      totals: { unitCost: '0.00', salePrice: '0.00' }
    }
    if (scopeIds && scopeIds.length === 0) return empty

    const page = query.page ?? 1
    const limit = query.limit ?? 50
    const base = () => {
      const qb = this.repository
        .createQueryBuilder('p')
        .leftJoin(ProductModelTypeOrmEntity, 'm', 'm.id = p.modelId')
        .leftJoin(BatchTypeOrmEntity, 'b', 'b.id = p.batchId')
      if (scopeIds) qb.andWhere('p.id IN (:...scopeIds)', { scopeIds })
      return this.applyFilters(qb, query)
    }

    const withStatus = (qb: SelectQueryBuilder<ProductTypeOrmEntity>) =>
      query.status?.length
        ? qb.andWhere('p.status IN (:...statuses)', { statuses: query.status })
        : qb

    const [sortField, sortDir] = this.parseSort(query.sort)
    const itemsQb = withStatus(base())
      .orderBy(SORT_COLUMNS[sortField], sortDir)
      .addOrderBy('p.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)

    const [entities, total, counts, sums] = await Promise.all([
      itemsQb.getMany(),
      withStatus(base()).getCount(),
      base()
        .select('p.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('p.status')
        .getRawMany<{ status: string; count: string }>(),
      withStatus(base())
        .select('COALESCE(SUM(p.unitCost), 0)', 'unitCost')
        .addSelect('COALESCE(SUM(p.salePrice), 0)', 'salePrice')
        .getRawOne<{ unitCost: string; salePrice: string }>()
    ])

    return {
      items: entities.map(ProductMapper.toDomain),
      total,
      statusCounts: Object.fromEntries(
        counts.map((row) => [row.status, Number(row.count)])
      ),
      totals: {
        unitCost: Number(sums?.unitCost ?? 0).toFixed(2),
        salePrice: Number(sums?.salePrice ?? 0).toFixed(2)
      }
    }
  }

  private parseSort(sort?: string): [ProductSortField, 'ASC' | 'DESC'] {
    if (!sort) return ['serialNumber', 'ASC']
    const [field, dir] = sort.split(':')
    const key = (Object.keys(SORT_COLUMNS) as ProductSortField[]).find(
      (candidate) => candidate.toLowerCase() === field.toLowerCase()
    )
    return [
      key ?? 'serialNumber',
      dir?.toLowerCase() === 'desc' ? 'DESC' : 'ASC'
    ]
  }

  private applyFilters(
    qb: SelectQueryBuilder<ProductTypeOrmEntity>,
    query: ProductPageQueryDto
  ) {
    const search = query.search?.trim()
    if (search) {
      // Escapa curingas do LIKE: a busca é por texto, não por padrão.
      const term = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      qb.andWhere('(p.serialNumber ILIKE :term OR m.name ILIKE :term)', {
        term
      })
    }
    if (query.modelId?.length)
      qb.andWhere('p.modelId IN (:...modelIds)', { modelIds: query.modelId })
    if (query.categoryId?.length)
      qb.andWhere('m.categoryId IN (:...categoryIds)', {
        categoryIds: query.categoryId
      })
    if (query.supplierId?.length)
      qb.andWhere('b.supplierId IN (:...supplierIds)', {
        supplierIds: query.supplierId
      })
    if (query.minPrice !== undefined)
      qb.andWhere('p.salePrice >= :minPrice', { minPrice: query.minPrice })
    if (query.maxPrice !== undefined)
      qb.andWhere('p.salePrice <= :maxPrice', { maxPrice: query.maxPrice })
    if (query.arrivedFrom)
      qb.andWhere('b.arrivalDate >= :arrivedFrom', {
        arrivedFrom: query.arrivedFrom
      })
    if (query.arrivedTo)
      qb.andWhere('b.arrivalDate <= :arrivedTo', { arrivedTo: query.arrivedTo })
    return qb
  }

  async findByStatus(status: ProductStatus): Promise<Product[]> {
    const entities = await this.repository.find({
      where: { status },
      order: { serialNumber: 'ASC' }
    })
    return entities.map(ProductMapper.toDomain)
  }

  async findById(id: UUID): Promise<Product | null> {
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) return null
    return ProductMapper.toDomain(entity)
  }

  async findManyByIds(
    ids: UUID[],
    status?: ProductStatus[]
  ): Promise<Product[]> {
    const where = status ? { id: In(ids), status: In(status) } : { id: In(ids) }
    const entities = await this.repository.findBy(where)
    return entities.map(ProductMapper.toDomain)
  }

  async findByBatchId(batchId: UUID): Promise<Product[]> {
    const entities = await this.repository.find({ where: { batchId } })
    return entities.map(ProductMapper.toDomain)
  }

  async findByBatchIds(batchIds: UUID[]): Promise<Product[]> {
    if (batchIds.length === 0) return []
    const entities = await this.repository.find({
      where: { batchId: In(batchIds) }
    })
    return entities.map(ProductMapper.toDomain)
  }

  async findExchangeBornIds(productIds: UUID[]): Promise<Set<UUID>> {
    if (productIds.length === 0) return new Set()
    const rows: { exchange_product_id: UUID }[] = await this.repository.query(
      `SELECT DISTINCT exchange_product_id FROM quality_occurrences
        WHERE exchange_product_id = ANY($1::uuid[])`,
      [productIds]
    )
    return new Set(rows.map((r) => r.exchange_product_id))
  }

  async create(product: Product): Promise<Product> {
    const entity = ProductMapper.toTypeOrm(product)
    const savedEntity = await this.repository.save(entity)
    return ProductMapper.toDomain(savedEntity)
  }

  /**
   * Grava SÓ custo e preço (nunca o `status` lido antes), com a peça travada:
   * uma ocorrência aberta entre a leitura e a gravação não é desfeita. As regras
   * de edição (vendida / perdida) são conferidas de novo com a linha travada.
   */
  async update(product: Product): Promise<Product> {
    await this.repository.manager.transaction(async (manager) => {
      const rows: { status: ProductStatus; unit_cost: string }[] =
        await manager.query(
          `SELECT status, unit_cost FROM products WHERE id = $1 FOR UPDATE`,
          [product.id]
        )
      if (rows.length === 0) throw new NotFoundException('Product not found')
      assertProductEditable(
        {
          status: rows[0].status,
          serial: product.serialNumber.getValue(),
          unitCost: rows[0].unit_cost
        },
        product.unitCost.getValue()
      )
      await manager.query(
        `UPDATE products SET unit_cost = $2, sale_price = $3 WHERE id = $1`,
        [product.id, product.unitCost.getValue(), product.salePrice.getValue()]
      )
    })
    const updated = await this.repository.findOne({ where: { id: product.id } })
    if (!updated) throw new NotFoundException('Product not found')
    return ProductMapper.toDomain(updated)
  }

  async updateStatus(id: UUID, status: ProductStatus): Promise<Product> {
    await this.repository.update(id, { status })
    const updatedEntity = await this.repository.findOne({ where: { id } })
    if (!updatedEntity) throw new NotFoundException('Product not found')
    return ProductMapper.toDomain(updatedEntity)
  }

  async updateManyStatus(ids: UUID[], status: ProductStatus): Promise<void> {
    await this.repository.update({ id: In(ids) }, { status })
    const updatedEntities = await this.repository.findBy({ id: In(ids) })
    if (updatedEntities.length !== ids.length) {
      throw new NotFoundException(
        'Algumas peças não foram encontradas. Atualize a página e escolha de novo.'
      )
    }
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }
}
