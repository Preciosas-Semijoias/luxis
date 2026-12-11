import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable
} from '@nestjs/common'
import { AppConfigService } from '@/shared/config/app-config.service'
import {
  hasCustomerCookies,
  isBearerClient,
  readBearer
} from '@/shared/infra/auth/customer/customer-principal'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

const normalize = (origin: string) =>
  origin.trim().replace(/\/+$/, '').toLowerCase()

/**
 * Defesa de CSRF para requisições que mudam estado e podem estar autenticadas
 * por cookie: o cabeçalho `Origin` precisa estar em `CORS_ORIGINS`. Sem `Origin`
 * ou com origem fora da lista: 403.
 *
 * Dispensa: métodos seguros; `Authorization: Bearer` (credencial que o navegador
 * não anexa sozinho); e `X-Preciosas-Client: bearer` quando NÃO há cookies de
 * sessão na requisição (app sem cookie). `CORS_ORIGINS=*` só vale fora de produção.
 */
@Injectable()
export class CookieOriginGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest()
    if (SAFE_METHODS.has(String(request.method).toUpperCase())) return true
    if (readBearer(request)) return true
    if (isBearerClient(request) && !hasCustomerCookies(request)) return true

    const origin = request.headers?.origin
    if (typeof origin !== 'string' || !origin) throw this.forbidden()

    const allowed = this.config.getCorsOrigins()
    if (allowed.includes('*')) {
      if (this.config.isProduction()) throw this.forbidden()
      return true
    }
    if (!allowed.map(normalize).includes(normalize(origin))) {
      throw this.forbidden()
    }
    return true
  }

  private forbidden() {
    return new ForbiddenException('Origem não permitida')
  }
}
