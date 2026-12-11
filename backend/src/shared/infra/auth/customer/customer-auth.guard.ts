import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common'
import {
  CUSTOMER_SESSION_COOKIE,
  readBearer,
  readCookie
} from '@/shared/infra/auth/customer/customer-principal'
import { COGNITO_PORT, CognitoPort } from '@/shared/infra/cognito/cognito.port'

/**
 * Guard das rotas de cliente. Aceita só o access token do Cognito (cookie
 * `preciosas_session` ou `Authorization: Bearer`), validado por JWKS na porta.
 * É independente do JWT interno: o token interno não passa aqui (a assinatura
 * não bate) e este não passa no `JwtAuthGuard`. Qualquer falha: 401 genérico.
 */
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(@Inject(COGNITO_PORT) private readonly cognito: CognitoPort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest()
    // Se veio Authorization, só ele vale (não cai para o cookie).
    const token = request.headers?.authorization
      ? readBearer(request)
      : readCookie(request, CUSTOMER_SESSION_COOKIE)
    if (!token) throw new UnauthorizedException('Não autenticado')
    try {
      const { sub, email } = await this.cognito.verifyAccessToken(token)
      request.customer = { sub, email }
      return true
    } catch {
      throw new UnauthorizedException('Não autenticado')
    }
  }
}
