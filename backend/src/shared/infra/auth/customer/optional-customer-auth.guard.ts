import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable
} from '@nestjs/common'
import {
  CUSTOMER_SESSION_COOKIE,
  readBearer,
  readCookie
} from '@/shared/infra/auth/customer/customer-principal'
import { COGNITO_PORT, CognitoPort } from '@/shared/infra/cognito/cognito.port'

/**
 * Como o `CustomerAuthGuard`, mas sem barrar: sem token, ou com token inválido
 * ou vencido, a requisição segue anônima (`request.customer` indefinido). Para
 * rotas que aceitam anônimas e dão mais à cliente logada (cotação do carrinho).
 */
@Injectable()
export class OptionalCustomerAuthGuard implements CanActivate {
  constructor(@Inject(COGNITO_PORT) private readonly cognito: CognitoPort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest()
    const token = request.headers?.authorization
      ? readBearer(request)
      : readCookie(request, CUSTOMER_SESSION_COOKIE)
    if (!token) return true
    try {
      const { sub, email } = await this.cognito.verifyAccessToken(token)
      request.customer = { sub, email }
    } catch {
      // token ruim: segue como anônima
    }
    return true
  }
}
