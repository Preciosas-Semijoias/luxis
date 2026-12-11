import { CustomerPortfolio } from '@/modules/customer-portfolio/domain/entities/customer-portfolio.entity'
import { UUID } from 'crypto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
export interface ICustomerPortfolioService {
  addCustomersToReseller(
    resellerId: UUID,
    customerIds: UUID[],
    user: UserPayload
  ): Promise<void>
  removeCustomersFromReseller(
    resellerId: UUID,
    customerIds: UUID[],
    user: UserPayload
  ): Promise<void>
  /** Venda: garante a cliente na carteira da vendedora (idempotente). */
  addCustomerOnSale(resellerId: UUID, customerId: UUID): Promise<void>
  /** Pedido atendido (CONTACTED/SOLD): garante a cliente na carteira (idempotente). */
  addCustomerOnOrderHandled(resellerId: UUID, customerId: UUID): Promise<void>
  /** Em quantas carteiras a cliente está. */
  countPortfoliosWithCustomer(customerId: UUID): Promise<number>
  getPortfolio(
    resellerId: UUID,
    user: UserPayload
  ): Promise<CustomerPortfolio | null>
}
