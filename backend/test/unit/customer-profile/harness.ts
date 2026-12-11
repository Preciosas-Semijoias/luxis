import fastifyCookie from '@fastify/cookie'
import { Module, ValidationPipe } from '@nestjs/common'
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import { ClientIpModule } from '@/shared/infra/http/client-ip.module'
import { ClientIpThrottlerGuard } from '@/shared/infra/http/client-ip-throttler.guard'
import { randomBytes, randomUUID, UUID } from 'crypto'
import { CustomerCpfService } from '@/modules/customer/application/services/customer-cpf.service'
import { CustomerProfileLimits } from '@/modules/customer/application/services/customer-profile-limits'
import { CustomerProfileService } from '@/modules/customer/application/services/customer-profile.service'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { anonymizedCustomer } from '@/modules/customer/domain/anonymization'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { CustomerProfileController } from '@/modules/customer/presentation/customer-profile.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { AppConfigService } from '@/shared/config/app-config.service'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { CPF_VAULT } from '@/shared/infra/crypto/cpf-vault.port'
import { LocalCpfVault } from '@/shared/infra/crypto/local-cpf-vault'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { GEOCODING_PORT } from '@/shared/infra/geocoding/geocoding.port'
import {
  cookieHeader,
  makeConfig,
  PASS,
  SITE_ORIGIN,
  TestEnv,
  uniqueEmail
} from '../customer-auth/harness'

// O ConfigModule real valida o ambiente ao ser importado (process.exit). Aqui ele
// é trocado por um módulo que entrega a configuração simulada de cada teste
// (mesmo expediente do harness de auth; precisa vir antes dos módulos reais).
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

export { PASS, SITE_ORIGIN, cookieHeader }

/** CPFs sintéticos válidos (dígitos verificadores corretos). */
export const CPF_A = '529.982.247-25'
export const CPF_B = '111.444.777-35'

/** Gera um CPF válido a partir de uma semente de 9 dígitos (só testes). */
export function cpfFrom(seed: number): string {
  const base = String(seed).padStart(9, '0').slice(-9)
  const digits = base.split('').map(Number)
  if (digits.every((d) => d === digits[0])) digits[8] = (digits[8] + 1) % 10
  const dv = (arr: number[]) => {
    const sum = arr.reduce((acc, d, i) => acc + d * (arr.length + 1 - i), 0)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  const d1 = dv(digits)
  const d2 = dv([...digits, d1])
  return [...digits, d1, d2].join('')
}

/** Repositório em memória com a mesma semântica de unicidade do banco. */
export class InMemoryCustomerRepository implements CustomerRepository {
  readonly store = new Map<string, Customer>()
  /** ids de clientes com venda (simula `sales.customer_id`). */
  readonly withSales = new Set<string>()

  async findPage(): Promise<never> {
    throw new Error('não usado')
  }
  async findAll() {
    return [...this.store.values()]
  }
  async findAllByIds(ids: UUID[]) {
    return ids.map((i) => this.store.get(i)).filter(Boolean) as Customer[]
  }
  async findById(id: UUID) {
    return this.store.get(id) ?? null
  }
  async findByCpfHash(h: string) {
    return this.find((c) => c.cpfHash === h)
  }
  async findByEmail(e: string) {
    return this.find((c) => c.email?.toLowerCase() === e.toLowerCase())
  }
  async findByCognitoSub(s: string) {
    return this.find((c) => c.cognitoSub === s)
  }
  async create(c: Customer) {
    this.assertUnique(c)
    this.store.set(c.id, c)
    return c
  }
  async update(c: Customer) {
    this.assertUnique(c)
    this.store.set(c.id, c)
    return c
  }
  async updateCpfCipher(id: UUID, cipher: string) {
    const c = this.store.get(id)
    if (c) c.cpfCipher = cipher
  }
  async delete(id: UUID) {
    this.store.delete(id)
  }
  async hasSales(id: UUID) {
    return this.withSales.has(id)
  }
  async anonymize(id: UUID) {
    if (this.store.has(id)) this.store.set(id, anonymizedCustomer(id))
  }

  private find(fn: (c: Customer) => boolean) {
    for (const c of this.store.values()) if (fn(c)) return c
    return null
  }
  private assertUnique(c: Customer) {
    for (const o of this.store.values()) {
      if (o.id === c.id) continue
      const dup =
        (c.cpfHash && o.cpfHash === c.cpfHash) ||
        (c.cognitoSub && o.cognitoSub === c.cognitoSub) ||
        (c.email && o.email === c.email)
      if (dup) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' })
      }
    }
  }
}

export interface ProfileEnv extends TestEnv {
  /** Geocodificação: coordenadas, null (não achou) ou 'down' (indisponível). */
  geocode?: { lat: number; lng: number } | null | 'down'
}

export async function buildProfileApp(opts: ProfileEnv = {}) {
  const config = makeConfig(opts)
  ;(globalThis as any).__customerAuthTestConfig = config
  const cognito = new FakeCognitoAdapter()
  const repo = new InMemoryCustomerRepository()
  const portfolioHolders = new Map<string, number>()
  const portfolio = {
    countPortfoliosWithCustomer: jest.fn(
      async (id: string) => portfolioHolders.get(id) ?? 0
    )
  }
  const geocode =
    opts.geocode === undefined ? { lat: -23.55, lng: -46.63 } : opts.geocode
  const geocoding = {
    geocodeCep: jest.fn(async () => {
      if (geocode === 'down') throw new Error('indisponível')
      return geocode
    })
  }
  const hasher = new CpfHasher(randomBytes(32).toString('base64'))
  const vault = new LocalCpfVault(randomBytes(32).toString('base64'))

  @Module({
    imports: [CustomerAuthModule],
    controllers: [CustomerProfileController],
    providers: [
      CustomerProfileService,
      CustomerProfileLimits,
      CustomerCpfService,
      { provide: AppConfigService, useValue: config },
      { provide: 'CpfHasher', useValue: hasher },
      { provide: CPF_VAULT, useValue: vault },
      { provide: 'CustomerRepository', useValue: repo },
      { provide: 'CustomerPortfolioService', useValue: portfolio },
      { provide: GEOCODING_PORT, useValue: geocoding }
    ]
  })
  class ProfileTestModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ProfileTestModule,
      ClientIpModule,
      ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100_000 }])
    ],
    providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }]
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

  const call = (
    method: 'GET' | 'PATCH' | 'DELETE',
    url: string,
    cookie?: string,
    payload?: object,
    headers: Record<string, string> = {}
  ) =>
    app.inject({
      method,
      url,
      payload: payload as never,
      headers: {
        ...(method !== 'GET' ? { origin: SITE_ORIGIN } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers
      }
    })

  /** Cadastra, confirma e abre a sessão pela API de auth; devolve o cookie. */
  const signUp = async (email = uniqueEmail(), ip = '10.0.0.1') => {
    const headers = { origin: SITE_ORIGIN, 'x-forwarded-for': ip }
    await app.inject({
      method: 'POST',
      url: '/public/v1/auth/sign-up',
      payload: { email, password: PASS } as never,
      headers
    })
    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/auth/confirm',
      payload: { email, code: '123456', password: PASS } as never,
      headers
    })
    const sub = (await cognito.adminGetUserByEmail(email))?.sub as string
    return { email, sub, cookie: cookieHeader(res) }
  }

  const me = (cookie?: string) => call('GET', '/public/v1/me', cookie)
  const patch = (
    cookie: string | undefined,
    payload: object,
    headers?: Record<string, string>
  ) => call('PATCH', '/public/v1/me', cookie, payload, headers)

  return {
    app,
    cognito,
    repo,
    portfolio,
    portfolioHolders,
    geocoding,
    vault,
    hasher,
    call,
    signUp,
    me,
    patch,
    moduleRef
  }
}

export type ProfileHarness = Awaited<ReturnType<typeof buildProfileApp>>

/** Corpo mínimo para criar o perfil. */
export const BASE_BODY = {
  name: 'Maria Silva',
  phone: '11987654321',
  acceptTerms: true,
  consentVersion: '2026-12-teste'
}

/** Cliente antiga cadastrada por revendedora (sem conta), opcionalmente com CPF. */
export async function seedLegacy(
  h: ProfileHarness,
  cpf?: string,
  extra: { name?: string; phone?: string } = {}
) {
  const id = randomUUID()
  const protectedCpf = cpf
    ? await h.moduleRef.get(CustomerCpfService).protect(cpf, id)
    : undefined
  const customer = new Customer(
    id,
    new Name(extra.name ?? 'Laura Antiga'),
    new PhoneNumber(extra.phone ?? '11911112222'),
    protectedCpf
      ? {
          cpfHash: protectedCpf.hash,
          cpfCipher: protectedCpf.cipher,
          cpfMask: protectedCpf.mask
        }
      : {}
  )
  await h.repo.create(customer)
  return customer
}

/** Todas as chaves de um JSON, em qualquer nível. */
export const collectKeys = (
  value: unknown,
  acc = new Set<string>()
): Set<string> => {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, acc)
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      acc.add(k)
      collectKeys(v, acc)
    }
  }
  return acc
}
