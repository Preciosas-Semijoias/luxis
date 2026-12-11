import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerMapper } from '@/shared/infra/persistence/typeorm/customer/mappers/customer.mapper'
import { UUID } from 'crypto'
import { SelectQueryBuilder } from 'typeorm'
import { CustomerPage } from '@/modules/customer/domain/repositories/customer.repository'
import {
  CustomerPageQueryDto,
  CustomerSortField
} from '@/modules/customer/application/dtos/customer-page-query.dto'
import {
  likeTerm,
  parseSort
} from '@/shared/infra/persistence/typeorm/page-helpers'

// Agregados por cliente sobre vendas não canceladas (subconsultas correlacionadas).
const VALID_SALES = (scoped: boolean) =>
  `FROM sales sa WHERE sa.customer_id = c.id AND sa.status <> 'CANCELLED'${
    scoped ? ' AND sa.reseller_id = :scopeReseller' : ''
  }`
const purchaseCountSql = (scoped: boolean) =>
  `(SELECT COUNT(*) ${VALID_SALES(scoped)})`
const totalSpentSql = (scoped: boolean) =>
  `(SELECT COALESCE(SUM(sa.total_amount), 0) ${VALID_SALES(scoped)})`
const lastPurchaseSql = (scoped: boolean) =>
  `(SELECT MAX(sa.sale_date) ${VALID_SALES(scoped)})`

/** Colunas permitidas na ordenação (lista branca; nunca texto livre). */
const SORT_COLUMNS: Record<CustomerSortField, string> = {
  name: 'c.name',
  phone: 'c.phone',
  purchaseCount: 'purchase_count',
  totalSpent: 'total_spent',
  lastPurchase: 'last_purchase'
}
import {
  ANONYMIZED_NAME,
  anonymizedPhoneFor
} from '@/modules/customer/domain/anonymization'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'

@Injectable()
export class CustomerTypeOrmRepository implements CustomerRepository {
  constructor(
    @InjectRepository(CustomerTypeOrmEntity)
    private readonly repository: Repository<CustomerTypeOrmEntity>
  ) {}
  async findPage(
    query: CustomerPageQueryDto,
    scopeIds?: UUID[],
    scopeResellerId?: UUID
  ): Promise<CustomerPage> {
    if (scopeIds && scopeIds.length === 0) return { items: [], total: 0 }
    const scoped = !!scopeResellerId
    const page = query.page ?? 1
    const limit = query.limit ?? 50
    const base = () => {
      const qb = this.repository.createQueryBuilder('c')
      if (scopeIds) qb.andWhere('c.id IN (:...scopeIds)', { scopeIds })
      if (scoped) qb.setParameter('scopeReseller', scopeResellerId)
      return this.applyFilters(qb, query, scoped)
    }

    const [sortField, sortDir] = parseSort(SORT_COLUMNS, query.sort, [
      'name',
      'ASC'
    ])
    const { entities, raw } = await base()
      .addSelect(purchaseCountSql(scoped), 'purchase_count')
      .addSelect(totalSpentSql(scoped), 'total_spent')
      .addSelect(lastPurchaseSql(scoped), 'last_purchase')
      .orderBy(SORT_COLUMNS[sortField as CustomerSortField], sortDir)
      .addOrderBy('c.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawAndEntities<{
        purchase_count: string
        total_spent: string
        last_purchase: Date | string | null
      }>()
    const total = await base().getCount()

    return {
      items: entities.map((entity, index) => {
        const row = raw[index]
        return Object.assign(CustomerMapper.toDomain(entity), {
          purchaseCount: Number(row.purchase_count),
          totalSpent: Number(row.total_spent).toFixed(2),
          lastPurchase: row.last_purchase
            ? new Date(row.last_purchase).toISOString()
            : null
        })
      }),
      total
    }
  }

  private applyFilters(
    qb: SelectQueryBuilder<CustomerTypeOrmEntity>,
    query: CustomerPageQueryDto,
    scoped: boolean
  ) {
    const search = query.search?.trim()
    if (search)
      qb.andWhere('(c.name ILIKE :term OR c.phone ILIKE :term)', {
        term: likeTerm(search)
      })
    if (query.minPurchases !== undefined)
      qb.andWhere(`${purchaseCountSql(scoped)} >= :minPurchases`, {
        minPurchases: query.minPurchases
      })
    if (query.maxPurchases !== undefined)
      qb.andWhere(`${purchaseCountSql(scoped)} <= :maxPurchases`, {
        maxPurchases: query.maxPurchases
      })
    if (query.minSpent !== undefined)
      qb.andWhere(`${totalSpentSql(scoped)} >= :minSpent`, {
        minSpent: query.minSpent
      })
    if (query.maxSpent !== undefined)
      qb.andWhere(`${totalSpentSql(scoped)} <= :maxSpent`, {
        maxSpent: query.maxSpent
      })
    if (query.lastPurchaseFrom)
      qb.andWhere(`${lastPurchaseSql(scoped)} >= :lastFrom`, {
        lastFrom: query.lastPurchaseFrom
      })
    if (query.lastPurchaseTo)
      qb.andWhere(`${lastPurchaseSql(scoped)} <= :lastTo`, {
        lastTo: query.lastPurchaseTo
      })
    return qb
  }

  async findAllByIds(ids: UUID[]): Promise<Customer[]> {
    const entities = await this.repository.find({ where: { id: In(ids) } })
    return entities.map(CustomerMapper.toDomain)
  }

  async create(customer: Customer): Promise<Customer> {
    const entity = CustomerMapper.toTypeOrm(customer)
    const savedEntity = await this.repository.save(entity)
    return CustomerMapper.toDomain(savedEntity)
  }

  async findById(id: UUID): Promise<Customer | null> {
    const entity = await this.repository.findOne({
      where: { id }
    })

    if (!entity) return null

    return CustomerMapper.toDomain(entity)
  }

  async findByCpfHash(cpfHash: string): Promise<Customer | null> {
    const entity = await this.repository.findOne({ where: { cpfHash } })
    return entity ? CustomerMapper.toDomain(entity) : null
  }

  async findByEmail(email: string): Promise<Customer | null> {
    // coluna citext: a comparação já ignora maiúsculas/minúsculas
    const entity = await this.repository.findOne({
      where: { email: email.trim() }
    })
    return entity ? CustomerMapper.toDomain(entity) : null
  }

  async findByCognitoSub(sub: string): Promise<Customer | null> {
    const entity = await this.repository.findOne({
      where: { cognitoSub: sub }
    })
    return entity ? CustomerMapper.toDomain(entity) : null
  }

  async hasSales(id: UUID): Promise<boolean> {
    const rows = await this.repository.manager.query(
      'SELECT 1 FROM sales WHERE customer_id = $1 LIMIT 1',
      [id]
    )
    return rows.length > 0
  }

  async anonymize(id: UUID): Promise<void> {
    // Tudo numa transação: o UPDATE (que zera o cognitoSub) vem antes do DELETE
    // dos favoritos, e a trava consultiva é a mesma do `add` de favoritos
    // (`cf:<id>`), então nenhum favorito novo entra depois da limpeza. Favoritos
    // são dado da cliente (LGPD): a linha fica por causa das vendas, a lista não.
    await this.repository.manager.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`cf:${id}`])
      await tx.getRepository(CustomerTypeOrmEntity).update(
        { id },
        {
          name: ANONYMIZED_NAME,
          phone: anonymizedPhoneFor(id),
          email: null,
          cpfHash: null,
          cpfCipher: null,
          cpfMask: null,
          cep: null,
          lat: null,
          lng: null,
          cognitoSub: null,
          marketingConsent: false,
          marketingConsentAt: null,
          termsAcceptedAt: null,
          termsVersion: null,
          status: CustomerStatus.DELETED
        }
      )
      await tx.query(`DELETE FROM customer_favorites WHERE customer_id = $1`, [
        id
      ])
    })
  }

  async updateCpfCipher(id: UUID, cipher: string): Promise<void> {
    await this.repository.update({ id }, { cpfCipher: cipher })
  }

  async update(customer: Customer): Promise<Customer> {
    const entity = await this.repository.findOne({ where: { id: customer.id } })
    if (!entity) throw new NotFoundException('Customer not found')
    const updatedEntity = CustomerMapper.toTypeOrm(customer)
    const savedEntity = await this.repository.save(updatedEntity)
    return CustomerMapper.toDomain(savedEntity)
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }

  async findAll(): Promise<Customer[]> {
    const entities = await this.repository.find()
    return entities.map(CustomerMapper.toDomain)
  }
}
