import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Between, Repository } from 'typeorm'
import { Batch } from '@/modules/batch/domain/entities/batch.entity'
import { BatchRepository } from '@/modules/batch/domain/repositories/batch.repository'
import { BatchPageQueryDto } from '@/modules/batch/application/dtos/batch-page-query.dto'
import {
  likeTerm,
  parseSort
} from '@/shared/infra/persistence/typeorm/page-helpers'
import { BatchSummaryDto } from '@/modules/batch/application/dtos/batch-summary.dto'
import { UUID } from 'crypto'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { BatchMapper } from '@/shared/infra/persistence/typeorm/batch/mappers/batch.mapper'

/**
 * Peça nascida de troca com o fornecedor (referenciada por alguma ocorrência):
 * não entra na quantidade nem no custo de compra do lote.
 */
const NOT_EXCHANGE_BORN = (alias: string): string =>
  `NOT EXISTS (SELECT 1 FROM quality_occurrences qx WHERE qx.exchange_product_id = ${alias}.id)`

@Injectable()
export class BatchTypeOrmRepository implements BatchRepository {
  constructor(
    @InjectRepository(BatchTypeOrmEntity)
    private readonly repository: Repository<BatchTypeOrmEntity>
  ) {}

  async findAllByMonthAndYear(month: number, year: number): Promise<Batch[]> {
    const startDate = new Date(year, month - 1, 1)
    const endDate = new Date(year, month, 0)

    const entities = await this.repository.find({
      where: {
        arrivalDate: Between(startDate, endDate)
      }
    })
    return entities.map(BatchMapper.toDomain)
  }

  async create(batch: Batch): Promise<Batch> {
    const entity = BatchMapper.toTypeOrm(batch)
    const savedEntity = await this.repository.save(entity)
    return BatchMapper.toDomain(savedEntity)
  }

  async findById(id: UUID): Promise<Batch | null> {
    const entity = await this.repository.findOne({
      where: { id }
    })
    if (!entity) return null
    return BatchMapper.toDomain(entity)
  }

  async findAll(): Promise<Batch[]> {
    const entities = await this.repository.find({
      order: { arrivalDate: 'DESC' }
    })
    return entities.map(BatchMapper.toDomain)
  }

  async findSummaries(): Promise<BatchSummaryDto[]> {
    const rows = await this.repository
      .createQueryBuilder('b')
      .leftJoin('suppliers', 's', 's.id = b.supplier_id')
      .leftJoin(
        'products',
        'p',
        `p.batch_id = b.id AND ${NOT_EXCHANGE_BORN('p')}`
      )
      .select('b.id', 'id')
      .addSelect('b.arrival_date', 'arrivalDate')
      .addSelect('b.supplier_id', 'supplierId')
      .addSelect("COALESCE(s.name, '')", 'supplierName')
      .addSelect('COUNT(p.id)', 'totalItems')
      .addSelect('COALESCE(SUM(p.unit_cost), 0)', 'totalCost')
      .addSelect('COUNT(DISTINCT p.model_id)', 'modelCount')
      .groupBy('b.id')
      .addGroupBy('s.name')
      .orderBy('b.arrival_date', 'DESC')
      .addOrderBy('b.id', 'ASC')
      .getRawMany<{
        id: UUID
        arrivalDate: Date
        supplierId: UUID
        supplierName: string
        totalItems: string
        totalCost: string
        modelCount: string
      }>()
    return rows.map((row) => ({
      id: row.id,
      arrivalDate: row.arrivalDate,
      supplierId: row.supplierId,
      supplierName: row.supplierName,
      totalItems: Number(row.totalItems),
      totalCost: Number(row.totalCost).toFixed(2),
      modelCount: Number(row.modelCount)
    }))
  }

  async findPage(
    query: BatchPageQueryDto
  ): Promise<{ items: Batch[]; total: number }> {
    const page = query.page ?? 1
    const limit = query.limit ?? 50
    const itemsSql = `(SELECT COUNT(*) FROM products p WHERE p.batch_id = b.id AND ${NOT_EXCHANGE_BORN('p')})`
    const costSql = `(SELECT COALESCE(SUM(p.unit_cost), 0) FROM products p WHERE p.batch_id = b.id AND ${NOT_EXCHANGE_BORN('p')})`
    const sortColumns: Record<string, string> = {
      arrivalDate: 'b.arrival_date',
      supplierName: 's.name',
      totalItems: 'items_count',
      totalCost: 'items_cost'
    }
    const base = () => {
      const qb = this.repository
        .createQueryBuilder('b')
        .leftJoin('suppliers', 's', 's.id = b.supplier_id')
      const search = query.search?.trim()
      if (search) qb.andWhere('s.name ILIKE :term', { term: likeTerm(search) })
      if (query.arrivalFrom)
        qb.andWhere('b.arrival_date >= :arrivalFrom', {
          arrivalFrom: query.arrivalFrom
        })
      if (query.arrivalTo)
        qb.andWhere('b.arrival_date <= :arrivalTo', {
          arrivalTo: query.arrivalTo
        })
      return qb
    }
    const [sortField, sortDir] = parseSort(sortColumns, query.sort, [
      'arrivalDate',
      'DESC'
    ])
    const entities = await base()
      .addSelect(itemsSql, 'items_count')
      .addSelect(costSql, 'items_cost')
      .orderBy(sortColumns[sortField], sortDir)
      .addOrderBy('b.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getMany()
    const total = await base().getCount()
    return { items: entities.map(BatchMapper.toDomain), total }
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }
}
