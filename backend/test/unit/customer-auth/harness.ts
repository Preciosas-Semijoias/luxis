import fastifyCookie from '@fastify/cookie'
import {
  Controller,
  Get,
  Post,
  UseGuards,
  ValidationPipe
} from '@nestjs/common'
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import { ClientIpThrottlerGuard } from '@/shared/infra/http/client-ip-throttler.guard'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { tokenAccounts } from '../helpers/token-accounts'
import { UUID } from 'crypto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

// O ConfigModule real valida o ambiente ao ser importado (process.exit). Aqui ele
// é trocado por um módulo que entrega a configuração simulada de cada teste.
jest.mock('@/shared/config/config.module', () => {
  const { Module } = require('@nestjs/common')
  const { AppConfigService } = require('@/shared/config/app-config.service')
  class ConfigModule {}
  Module({
    providers: [
      {
        provide: AppConfigService,
        useFactory: () => (globalThis as any).__customerAuthTestConfig
      }
    ],
    exports: [AppConfigService]
  })(ConfigModule)
  return { ConfigModule }
})

export const SITE_ORIGIN = 'https://site.example.com'
export const PASS = 'Senha12345x'
export const INTERNAL_SECRET = 'segredo-interno-de-teste'

export interface TestEnv {
  env?: 'development' | 'test' | 'production'
  origins?: string[]
  /** SITE_PROXY_SECRET simulado (sem ele o x-preciosas-client-ip é ignorado). */
  proxySecret?: string
  ordersPerDay?: number
  cepChangesPerDay?: number
}

/** Configuração simulada: só o que o módulo de autenticação de cliente lê. */
export function makeConfig({
  env = 'test',
  origins = [SITE_ORIGIN],
  proxySecret,
  ordersPerDay = 20,
  cepChangesPerDay = 5
}: TestEnv = {}) {
  return {
    getNodeEnv: () => env,
    isProduction: () => env === 'production',
    isTest: () => env === 'test',
    getCorsOrigins: () => origins,
    getCustomerCookieSecure: () => env !== 'development' && env !== 'test',
    isCustomerPurgeEnabled: () => false,
    getAuthMinResponseMs: () => 0,
    getAuthCookieName: () => 'preciosas_auth_token',
    getJwtSecret: () => INTERNAL_SECRET,
    getSiteProxySecret: () => proxySecret,
    getOrdersPerCustomerPerDay: () => ordersPerDay,
    getCepChangesPerCustomerPerDay: () => cepChangesPerDay
  }
}

/** Rota interna de mentira, protegida pelo guard JWT interno de verdade. */
@Controller('internal')
class InternalProbeController {
  @UseGuards(JwtAuthGuard)
  @Get('ping')
  ping() {
    return { ok: true }
  }
}

/** Como a 2.5/2.8 vão usar: guard de cliente + Origin, só importando o módulo. */
@Controller('probe')
class CustomerProbeController {
  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@CurrentCustomer() customer: CustomerPrincipal) {
    return customer
  }

  @UseGuards(CustomerAuthGuard, CookieOriginGuard)
  @Post('echo')
  echo(@CurrentCustomer() customer: CustomerPrincipal) {
    return { sub: customer.sub }
  }
}

export async function buildApp(opts: TestEnv = {}) {
  const config = makeConfig(opts)
  const cognito = new FakeCognitoAdapter()

  ;(globalThis as any).__customerAuthTestConfig = config

  const accounts = tokenAccounts()
  const moduleRef = await Test.createTestingModule({
    imports: [
      CustomerAuthModule,
      ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100_000 }]),
      PassportModule,
      JwtModule.register({ secret: INTERNAL_SECRET })
    ],
    controllers: [InternalProbeController, CustomerProbeController],
    providers: [
      JwtStrategy,
      { provide: 'UserRepository', useValue: accounts },
      { provide: AppConfigService, useValue: config },
      { provide: APP_GUARD, useClass: ClientIpThrottlerGuard }
    ]
  })
    .overrideProvider(COGNITO_PORT)
    .useValue(cognito)
    .compile()

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter({ trustProxy: true })
  )
  await app.register(fastifyCookie as never)
  app.useGlobalFilters(
    new GlobalExceptionFilter(config as never, app.get(HttpAdapterHost))
  )
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )
  await app.init()
  await app.getHttpAdapter().getInstance().ready()

  const internalJwt = moduleRef.get(JwtService).sign({
    sub: accounts.add(Role.ADMIN, 'u1' as UUID),
    email: 'admin@x.com',
    role: 'ADMIN',
    status: 'ACTIVE',
    name: 'Admin'
  })
  const post = (
    url: string,
    payload?: object,
    headers: Record<string, string> = {}
  ) =>
    app.inject({
      method: 'POST',
      url: `/public/v1/auth/${url}`,
      payload: payload as never,
      headers: { origin: SITE_ORIGIN, ...headers }
    })

  return { app, cognito, config, post, internalJwt, moduleRef }
}

export type Harness = Awaited<ReturnType<typeof buildApp>>

let counter = 0
/** E-mail sintético único por chamada (nunca dado real). */
export const uniqueEmail = () => `cliente${++counter}@example.com`

/** Cadastra e confirma pela própria API; devolve o e-mail. */
export async function registerConfirmed(
  post: Harness['post'],
  email = uniqueEmail()
) {
  await post('sign-up', { email, password: PASS })
  await post('confirm', { email, code: '123456' })
  return email
}

export const cookieHeader = (res: {
  cookies: { name: string; value: string }[]
}) => res.cookies.map((c) => `${c.name}=${c.value}`).join('; ')
