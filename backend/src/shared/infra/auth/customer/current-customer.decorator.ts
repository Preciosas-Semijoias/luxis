import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'

/** Cliente colocado na requisição pelo `CustomerAuthGuard`. */
export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CustomerPrincipal =>
    ctx.switchToHttp().getRequest().customer
)
