import { randomUUID, UUID } from 'crypto'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { CustomerPageQueryDto } from '@/modules/customer/application/dtos/customer-page-query.dto'
import { CustomerPortfolio } from '@/modules/customer-portfolio/domain/entities/customer-portfolio.entity'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { CustomerCreatedHandler } from '@/modules/customer-portfolio/application/handlers/customer-created.handler'
import { CustomerDeletedHandler } from '@/modules/customer-portfolio/application/handlers/customer-deleted.handler'
import { CustomerTransferredHandler } from '@/modules/customer-portfolio/application/handlers/customer-transferred.handler'
import { EventDispatcher } from '@/shared/events/event-dispatcher'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'

/** Cliente sintética; com `conta` simula uma cliente do site (e-mail, CPF protegido). */
export function makeCustomer(name: string, conta = false): Customer {
  return new Customer(
    randomUUID(),
    new Name(name),
    new PhoneNumber('11987654321'),
    conta
      ? {
          email: new Email('cliente@exemplo.com'),
          cpfMask: '***.***.***-25',
          cpfHash: 'hash-secreto',
          cpfCipher: 'v1:cifra-secreta',
          cep: '01310100',
          lat: -23.56,
          lng: -46.65,
          cognitoSub: 'sub-secreto',
          status: CustomerStatus.ACTIVE
        }
      : {}
  )
}

/** Repositório de carteira em memória (uma carteira por revendedora, N:N com clientes). */
export class FakePortfolioRepository {
  readonly portfolios = new Map<UUID, CustomerPortfolio>()
  saves = 0

  async findByResellerId(resellerId: UUID) {
    const found = this.portfolios.get(resellerId)
    if (!found) return null
    // devolve cópia: mutar a entidade sem `save` não pode persistir
    return new CustomerPortfolio(
      found.id,
      found.resellerId,
      new Set(found.customers)
    )
  }

  async save(portfolio: CustomerPortfolio) {
    this.saves += 1
    this.portfolios.set(
      portfolio.resellerId,
      new CustomerPortfolio(
        portfolio.id,
        portfolio.resellerId,
        new Set(portfolio.customers)
      )
    )
  }

  async countByCustomerId(customerId: UUID) {
    return [...this.portfolios.values()].filter((p) =>
      p.hasCustomer(customerId)
    ).length
  }

  give(resellerId: UUID, ...customers: Customer[]) {
    const portfolio =
      this.portfolios.get(resellerId) ??
      new CustomerPortfolio(randomUUID(), resellerId)
    for (const customer of customers) portfolio.addCustomer(customer.id)
    this.portfolios.set(resellerId, portfolio)
  }

  idsOf(resellerId: UUID): UUID[] {
    return this.portfolios.get(resellerId)?.customers ?? []
  }
}

/** Repositório de clientes em memória; `findPage` honra o escopo e a busca como o SQL. */
export class FakeCustomerRepository {
  readonly rows = new Map<UUID, Customer>()
  /** Clientes com venda (o banco impede apagá-las: FK RESTRICT). */
  readonly withSales = new Set<UUID>()

  async hasSales(id: UUID) {
    return this.withSales.has(id)
  }

  add(...customers: Customer[]) {
    for (const customer of customers) this.rows.set(customer.id, customer)
  }

  async findById(id: UUID) {
    return this.rows.get(id) ?? null
  }

  async findAll() {
    return [...this.rows.values()]
  }

  async findAllByIds(ids: UUID[]) {
    return ids.flatMap((id) => this.rows.get(id) ?? [])
  }

  async findPage(query: CustomerPageQueryDto, scopeIds?: UUID[]) {
    const term = query.search?.trim().toLowerCase()
    const items = [...this.rows.values()]
      .filter((c) => !scopeIds || scopeIds.includes(c.id))
      .filter((c) => !term || c.name.getValue().toLowerCase().includes(term))
      .map((c) =>
        Object.assign(c, {
          purchaseCount: 0,
          totalSpent: '0.00',
          lastPurchase: null
        })
      )
    return { items, total: items.length }
  }

  async update(customer: Customer) {
    this.rows.set(customer.id, customer)
    return customer
  }

  async delete(id: UUID) {
    this.rows.delete(id)
  }
}

const silentLogger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() }

/** Monta serviço de carteira real + dispatcher com os 3 handlers reais. */
export function buildPortfolioWorld() {
  const portfolios = new FakePortfolioRepository()
  const customers = new FakeCustomerRepository()
  const service = new CustomerPortfolioService(
    portfolios as never,
    silentLogger as never
  )
  const dispatcher = new EventDispatcher()
  new CustomerCreatedHandler(service, dispatcher, silentLogger as never)
  new CustomerDeletedHandler(service, dispatcher, silentLogger as never)
  new CustomerTransferredHandler(service, dispatcher, silentLogger as never)
  return { portfolios, customers, service, dispatcher }
}
