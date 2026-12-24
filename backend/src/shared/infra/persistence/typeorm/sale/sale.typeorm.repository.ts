import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
  In
} from 'typeorm'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import {
  CustomerPurchaseFacts,
  SalePage,
  SaleRepository,
  SaleSummary
} from '@/modules/sale/domain/repositories/sale.repository'
import {
  SalePageQueryDto,
  SaleSortField
} from '@/modules/sale/application/dtos/sale-page-query.dto'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { UUID } from 'crypto'
import { SaleMapper } from '@/shared/infra/persistence/typeorm/sale/mappers/sale.mapper'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'

/** Colunas permitidas na ordenação (lista branca; nunca texto livre). */
const SORT_COLUMNS: Record<SaleSortField, string> = {
  saleDate: 's.saleDate',
  totalAmount: 's.totalAmount',
  status: 's.status',
  paymentMethod: 's.paymentMethod',
  customerName: 'c.name',
  resellerName: 'u.name'
}

@Injectable()
export class SaleTypeOrmRepository implements SaleRepository {
  constructor(
    @InjectRepository(SaleTypeOrmEntity)
    private readonly repository: Repository<SaleTypeOrmEntity>,
    private readonly dataSource: DataSource
  ) {}

  /** Saldo das parcelas em aberto de uma venda (mesma regra do KPI no cliente). */
  private static readonly OUTSTANDING_SQL =
    `CASE WHEN s.status IN ('INSTALLMENTS_PENDING','INSTALLMENTS_OVERDUE')
    THEN s.total_amount * (GREATEST(1, s.number_installments) - LEAST(GREATEST(1, s.number_installments), GREATEST(0, s.installments_paid)))
         / GREATEST(1, s.number_installments)
    ELSE 0 END`

  async summarize(scopeResellerId?: UUID): Promise<SaleSummary> {
    const params: unknown[] = scopeResellerId ? [scopeResellerId] : []
    const and = scopeResellerId ? 'AND s.reseller_id = $1' : ''
    const outstanding = SaleTypeOrmRepository.OUTSTANDING_SQL
    const [daily, byReseller, byStatus, overdue] = await Promise.all([
      this.repository.query(
        `SELECT to_char(s.sale_date, 'YYYY-MM-DD') AS day,
                COUNT(*)::int AS count,
                COALESCE(SUM(s.total_amount), 0)::text AS "totalAmount",
                COALESCE(SUM((SELECT COUNT(*) FROM sale_products sp WHERE sp.sale_id = s.id)), 0)::int AS pieces
           FROM sales s
          WHERE s.status NOT IN ('PENDING', 'CANCELLED')
            AND s.sale_date >= date_trunc('month', CURRENT_DATE - interval '5 months')::date ${and}
          GROUP BY 1 ORDER BY 1`,
        params
      ),
      this.repository.query(
        `SELECT s.reseller_id AS "resellerId",
                TRIM(CONCAT(u.name, ' ', u.surname)) AS "resellerName",
                COUNT(*)::int AS count,
                COALESCE(SUM(s.total_amount), 0)::text AS "totalAmount"
           FROM sales s LEFT JOIN users u ON u.id = s.reseller_id
          WHERE s.status NOT IN ('PENDING', 'CANCELLED')
            AND s.sale_date >= date_trunc('month', CURRENT_DATE)::date
            AND s.sale_date <= CURRENT_DATE ${and}
          GROUP BY 1, 2 ORDER BY SUM(s.total_amount) DESC, COUNT(*) DESC`,
        params
      ),
      this.repository.query(
        `SELECT s.status AS status, COUNT(*)::int AS count,
                COALESCE(SUM(s.total_amount), 0)::text AS "totalAmount",
                COALESCE(SUM(${outstanding}), 0)::text AS outstanding,
                (COUNT(*) FILTER (WHERE (${outstanding}) > 0))::int AS "openCount"
           FROM sales s WHERE TRUE ${and}
          GROUP BY s.status`,
        params
      ),
      this.repository.query(
        `SELECT s.id, s.customer_id AS "customerId", COALESCE(c.name, '') AS "customerName",
                TRIM(CONCAT(u.name, ' ', u.surname)) AS "resellerName",
                to_char(s.sale_date, 'YYYY-MM-DD') AS "saleDate",
                (${outstanding})::text AS outstanding
           FROM sales s
           LEFT JOIN customers c ON c.id = s.customer_id
           LEFT JOIN users u ON u.id = s.reseller_id
          WHERE s.status = 'INSTALLMENTS_OVERDUE' ${and}
          ORDER BY (${outstanding}) DESC, s.id
          LIMIT 20`,
        params
      )
    ])
    return { daily, byReseller, byStatus, topOverdue: overdue }
  }

  async customerFacts(scopeResellerId?: UUID): Promise<CustomerPurchaseFacts> {
    const params: unknown[] = scopeResellerId ? [scopeResellerId] : []
    const scope = scopeResellerId ? 'AND s.reseller_id = $1' : ''
    const valid = `s.status <> 'CANCELLED' AND s.customer_id IS NOT NULL ${scope}`
    const monthStart = `date_trunc('month', CURRENT_DATE)::date`
    const previousStart = `(date_trunc('month', CURRENT_DATE) - interval '1 month')::date`
    const [totals, windows, byMonth] = await Promise.all([
      this.repository.query(
        `SELECT COUNT(*) FILTER (WHERE first_sale >= ${monthStart})::int AS "newThisMonth",
                COUNT(*) FILTER (WHERE purchases >= 2)::int AS recurring
           FROM (SELECT MIN(s.sale_date) AS first_sale, COUNT(*) AS purchases
                   FROM sales s WHERE ${valid} GROUP BY s.customer_id) c`,
        params
      ),
      this.repository.query(
        `SELECT
           COUNT(DISTINCT s.customer_id) FILTER (
             WHERE s.sale_date >= ${monthStart} AND s.sale_date <= CURRENT_DATE)::int AS "buyersThisMonth",
           COUNT(DISTINCT s.customer_id) FILTER (
             WHERE s.sale_date >= ${previousStart}
               AND s.sale_date <= LEAST(
                 ${previousStart} + (EXTRACT(DAY FROM CURRENT_DATE)::int - 1),
                 ${monthStart} - 1))::int AS "buyersPreviousMonth"
           FROM sales s WHERE ${valid}`,
        params
      ),
      this.repository.query(
        `SELECT to_char(s.sale_date, 'YYYY-MM') AS month,
                COUNT(DISTINCT s.customer_id)::int AS buyers
           FROM sales s
          WHERE ${valid}
            AND s.sale_date >= date_trunc('month', CURRENT_DATE - interval '5 months')::date
          GROUP BY 1 ORDER BY 1`,
        params
      )
    ])
    return {
      newThisMonth: totals[0]?.newThisMonth ?? 0,
      recurring: totals[0]?.recurring ?? 0,
      buyersThisMonth: windows[0]?.buyersThisMonth ?? 0,
      buyersPreviousMonth: windows[0]?.buyersPreviousMonth ?? 0,
      buyersByMonth: byMonth
    }
  }

  async updateLocked(id: UUID, change: (current: Sale) => Sale): Promise<Sale> {
    return await this.dataSource.transaction(async (manager) => {
      const sale = change(await this.lockById(manager, id))
      const entity = await this.persistWithProducts(manager, sale)
      return SaleMapper.toDomain(entity, sale.productIds, sale.appliedPrices)
    })
  }

  async create(sale: Sale): Promise<Sale> {
    const savedEntity = await this.dataSource.transaction((manager) =>
      this.persistWithProducts(manager, sale)
    )
    return SaleMapper.toDomain(savedEntity, sale.productIds, sale.appliedPrices)
  }

  async findById(id: UUID): Promise<Sale | null> {
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) return null
    const lines = await this.findLinesBySaleId(
      this.dataSource.manager,
      entity.id
    )
    return SaleMapper.toDomain(entity, lines.productIds, lines.appliedPrices)
  }

  async findPage(
    query: SalePageQueryDto,
    scopeResellerId?: UUID
  ): Promise<SalePage> {
    const page = query.page ?? 1
    const limit = query.limit ?? 50
    const base = () => {
      const qb = this.repository
        .createQueryBuilder('s')
        .leftJoin(CustomerTypeOrmEntity, 'c', 'c.id = s.customerId')
        .leftJoin(UserTypeOrmEntity, 'u', 'u.id = s.resellerId')
      if (scopeResellerId)
        qb.andWhere('s.resellerId = :scopeResellerId', { scopeResellerId })
      return this.applyFilters(qb, query)
    }
    const withStatus = (qb: SelectQueryBuilder<SaleTypeOrmEntity>) =>
      query.status?.length
        ? qb.andWhere('s.status IN (:...statuses)', { statuses: query.status })
        : qb

    const [sortField, sortDir] = this.parseSort(query.sort)
    const itemsQb = withStatus(base())
      .orderBy(SORT_COLUMNS[sortField], sortDir)
      .addOrderBy('s.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)

    const [entities, total, counts, sums] = await Promise.all([
      itemsQb.getMany(),
      withStatus(base()).getCount(),
      base()
        .select('s.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('s.status')
        .getRawMany<{ status: string; count: string }>(),
      withStatus(base())
        .select('COALESCE(SUM(s.totalAmount), 0)', 'totalAmount')
        .getRawOne<{ totalAmount: string }>()
    ])

    return {
      items: await this.toDomainList(entities),
      total,
      statusCounts: Object.fromEntries(
        counts.map((row) => [row.status, Number(row.count)])
      ),
      totals: { totalAmount: Number(sums?.totalAmount ?? 0).toFixed(2) }
    }
  }

  private parseSort(sort?: string): [SaleSortField, 'ASC' | 'DESC'] {
    if (!sort) return ['saleDate', 'DESC']
    const [field, dir] = sort.split(':')
    const key = (Object.keys(SORT_COLUMNS) as SaleSortField[]).find(
      (candidate) => candidate.toLowerCase() === field.toLowerCase()
    )
    return [key ?? 'saleDate', dir?.toLowerCase() === 'asc' ? 'ASC' : 'DESC']
  }

  private applyFilters(
    qb: SelectQueryBuilder<SaleTypeOrmEntity>,
    query: SalePageQueryDto
  ) {
    const search = query.search?.trim()
    if (search) {
      // Escapa curingas do LIKE: a busca é por texto, não por padrão.
      const term = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      qb.andWhere(
        "(c.name ILIKE :term OR CONCAT(u.name, ' ', u.surname) ILIKE :term)",
        { term }
      )
    }
    if (query.paymentMethod?.length)
      qb.andWhere('s.paymentMethod IN (:...methods)', {
        methods: query.paymentMethod
      })
    if (query.resellerId?.length)
      qb.andWhere('s.resellerId IN (:...resellerIds)', {
        resellerIds: query.resellerId
      })
    if (query.customerId?.length)
      qb.andWhere('s.customerId IN (:...customerIds)', {
        customerIds: query.customerId
      })
    if (query.minTotal !== undefined)
      qb.andWhere('s.totalAmount >= :minTotal', { minTotal: query.minTotal })
    if (query.maxTotal !== undefined)
      qb.andWhere('s.totalAmount <= :maxTotal', { maxTotal: query.maxTotal })
    if (query.soldFrom)
      qb.andWhere('s.saleDate >= :soldFrom', { soldFrom: query.soldFrom })
    if (query.soldTo)
      qb.andWhere('s.saleDate <= :soldTo', { soldTo: query.soldTo })
    return qb
  }

  async delete(
    id: UUID,
    assertCanDelete: (current: Sale) => void
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      assertCanDelete(await this.lockById(manager, id))
      await manager.delete(SaleProductTypeOrmEntity, { saleId: id })
      await manager.delete(SaleTypeOrmEntity, { id })
    })
  }

  /** Lê a venda travando a linha até o fim da transação. */
  private async lockById(manager: EntityManager, id: UUID): Promise<Sale> {
    const entity = await manager.findOne(SaleTypeOrmEntity, {
      where: { id },
      lock: { mode: 'pessimistic_write' }
    })
    if (!entity) throw new NotFoundException('Venda não encontrada.')
    const lines = await this.findLinesBySaleId(manager, id)
    return SaleMapper.toDomain(entity, lines.productIds, lines.appliedPrices)
  }

  private async persistWithProducts(
    manager: EntityManager,
    sale: Sale
  ): Promise<SaleTypeOrmEntity> {
    const entity = await manager.save(
      SaleTypeOrmEntity,
      SaleMapper.toTypeOrm(sale)
    )
    await this.syncLines(manager, sale)
    return entity
  }

  /** Grava só as linhas que mudaram (o histórico registra cada uma). */
  private async syncLines(manager: EntityManager, sale: Sale): Promise<void> {
    const current = await manager.find(SaleProductTypeOrmEntity, {
      where: { saleId: sale.id }
    })
    const before = new Map(current.map((line) => [line.productId, line]))
    const wanted = new Set(sale.productIds)
    const removed = current
      .map((line) => line.productId)
      .filter((id) => !wanted.has(id))
    if (removed.length > 0) {
      await manager.delete(SaleProductTypeOrmEntity, {
        saleId: sale.id,
        productId: In(removed)
      })
    }
    const price = (value: string | null) =>
      value === null ? null : Number(value)
    for (const [position, productId] of sale.productIds.entries()) {
      const appliedPrice = sale.appliedPrices.get(productId) ?? null
      const line = before.get(productId)
      if (!line) {
        await manager.insert(SaleProductTypeOrmEntity, {
          saleId: sale.id,
          productId,
          position,
          appliedPrice
        })
      } else if (
        line.position !== position ||
        price(line.appliedPrice) !== price(appliedPrice)
      ) {
        await manager.update(
          SaleProductTypeOrmEntity,
          { saleId: sale.id, productId },
          { position, appliedPrice }
        )
      }
    }
  }

  private async findLinesBySaleId(
    manager: EntityManager,
    saleId: UUID
  ): Promise<{ productIds: UUID[]; appliedPrices: Map<UUID, string> }> {
    const saleProducts = await manager.find(SaleProductTypeOrmEntity, {
      where: { saleId },
      order: { position: 'ASC' }
    })

    return {
      productIds: saleProducts.map((saleProduct) => saleProduct.productId),
      appliedPrices: new Map(
        saleProducts
          .filter((saleProduct) => saleProduct.appliedPrice !== null)
          .map((saleProduct) => [
            saleProduct.productId,
            saleProduct.appliedPrice as string
          ])
      )
    }
  }

  private async toDomainList(entities: SaleTypeOrmEntity[]): Promise<Sale[]> {
    if (entities.length === 0) return []

    const saleIds = entities.map((entity) => entity.id)
    const saleProductRepository = this.dataSource.getRepository(
      SaleProductTypeOrmEntity
    )
    const saleProducts = await saleProductRepository
      .createQueryBuilder('saleProduct')
      .where('saleProduct.sale_id IN (:...saleIds)', { saleIds })
      .orderBy('saleProduct.sale_id', 'ASC')
      .addOrderBy('saleProduct.position', 'ASC')
      .getMany()

    const productsBySaleId = new Map<UUID, UUID[]>()
    const appliedBySaleId = new Map<UUID, Map<UUID, string>>()
    for (const saleProduct of saleProducts) {
      const productIds = productsBySaleId.get(saleProduct.saleId) ?? []
      productIds.push(saleProduct.productId)
      productsBySaleId.set(saleProduct.saleId, productIds)
      if (saleProduct.appliedPrice !== null) {
        const applied = appliedBySaleId.get(saleProduct.saleId) ?? new Map()
        applied.set(saleProduct.productId, saleProduct.appliedPrice)
        appliedBySaleId.set(saleProduct.saleId, applied)
      }
    }

    return entities.map((entity) =>
      SaleMapper.toDomain(
        entity,
        productsBySaleId.get(entity.id),
        appliedBySaleId.get(entity.id)
      )
    )
  }
}
