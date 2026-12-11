import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { ORDER_CODE_ALPHABET } from '@/modules/order/domain/services/order-code'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'

const CODE_PATTERN = new RegExp(`^[${ORDER_CODE_ALPHABET}]{6}$`)

@Injectable()
export class MarkOrderWaOpenedUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customers: CustomerRepository,
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository
  ) {}

  /** Marca que a cliente abriu o WhatsApp; só a dona do pedido (senão 404). */
  async execute(principal: CustomerPrincipal, code: string): Promise<void> {
    const normalized = code.trim().toUpperCase()
    if (!CODE_PATTERN.test(normalized)) throw this.notFound()
    const customer = await this.customers.findByCognitoSub(principal.sub)
    if (!customer) throw this.notFound()
    const ok = await this.orders.markWaOpened(
      normalized,
      customer.id,
      new Date()
    )
    if (!ok) throw this.notFound()
  }

  private notFound() {
    return new NotFoundException('Order not found')
  }
}
