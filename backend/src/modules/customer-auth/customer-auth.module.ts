import { Module } from '@nestjs/common'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { CustomerAccountPurgeService } from '@/modules/customer-auth/application/services/customer-account-purge.service'
import { CustomerAuthService } from '@/modules/customer-auth/application/services/customer-auth.service'
import { AuthCookieService } from '@/modules/customer-auth/presentation/auth-cookie.service'
import { AuthRateLimitGuard } from '@/modules/customer-auth/presentation/auth-rate-limit.guard'
import { CustomerAuthController } from '@/modules/customer-auth/presentation/customer-auth.controller'
import { ConfigModule } from '@/shared/config/config.module'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { CognitoModule } from '@/shared/infra/cognito/cognito.module'
import { ClientIpModule } from '@/shared/infra/http/client-ip.module'

/**
 * Autenticação da cliente (Cognito via BFF). Quem tiver rotas de cliente
 * (2.5 `/me`, 2.8 `/orders`) importa este módulo e usa
 * `@UseGuards(CustomerAuthGuard, CookieOriginGuard)` + `@CurrentCustomer()`.
 */
@Module({
  imports: [ConfigModule, CognitoModule, ClientIpModule],
  controllers: [CustomerAuthController],
  providers: [
    CustomerAuthService,
    AuthCookieService,
    AuthRateLimiter,
    AuthRateLimitGuard,
    CustomerAuthGuard,
    CookieOriginGuard,
    CustomerAccountPurgeService
  ],
  // Os guards precisam de COGNITO_PORT e AppConfigService no módulo que os usa.
  exports: [
    CustomerAuthGuard,
    CookieOriginGuard,
    CognitoModule,
    ConfigModule,
    ClientIpModule,
    // perfil da cliente (2.5): limites compartilhados e limpeza de cookies
    AuthRateLimiter,
    AuthCookieService
  ]
})
export class CustomerAuthModule {}
