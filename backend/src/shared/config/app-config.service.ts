import { BadRequestException, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  buildPostgresConnection,
  PostgresConnection
} from '@/shared/config/postgres-connection'

import { resolveTrustProxyHops } from '@/shared/infra/http/client-ip'

const positiveInt = (raw: string | undefined, fallback: number): number =>
  raw !== undefined && /^\d+$/.test(raw) && Number(raw) > 0
    ? Number(raw)
    : fallback

type NodeEnv = 'development' | 'test' | 'production' | 'spec'
type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace'

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService) {}

  getPort(): number {
    return this.config.get<number>('PORT', 3000)
  }

  getNodeEnv(): NodeEnv {
    return this.config.get<NodeEnv>('NODE_ENV', 'development')
  }

  getDatabaseUrl(): string | undefined {
    return this.config.get<string>('DATABASE_URL')
  }

  isProduction(): boolean {
    return this.getNodeEnv() === 'production'
  }

  isTest(): boolean {
    return this.getNodeEnv() === 'test'
  }

  getJwtSecret(): string {
    const secret = this.config.get<string>('JWT_SECRET')
    if (!secret) {
      throw new BadRequestException(
        'JWT_SECRET is not defined in environment variables'
      )
    }
    return secret
  }

  getJwtExpirationTime(): string | undefined {
    return this.config.get<string>('JWT_EXPIRATION_TIME')
  }

  getAuthCookieName(): string {
    return this.config.get<string>('AUTH_COOKIE_NAME', 'preciosas_auth_token')
  }

  /** Cookies de sessão do cliente: `Secure` sempre, menos em development/test (http local). */
  getCustomerCookieSecure(): boolean {
    const env = this.getNodeEnv()
    return env !== 'development' && env !== 'test'
  }

  /** Rotina de remoção de contas de cliente não confirmadas: padrão ligado só em produção. */
  isCustomerPurgeEnabled(): boolean {
    const raw = this.config.get<string>('CUSTOMER_PURGE_ENABLED')
    if (raw === 'true') return true
    if (raw === 'false') return false
    return this.isProduction()
  }

  /** Limpeza de favoritos anônimos (12 meses): padrão ligado só em produção. */
  isFavoritesPurgeEnabled(): boolean {
    const raw = this.config.get<string>('FAVORITES_PURGE_ENABLED')
    if (raw === 'true') return true
    if (raw === 'false') return false
    return this.isProduction()
  }

  /** Rotina de retenção de pedidos (expirar e apagar): padrão ligado só em produção. */
  isOrderRetentionEnabled(): boolean {
    const raw = this.config.get<string>('LEAD_RETENTION_ENABLED')
    if (raw === 'true') return true
    if (raw === 'false') return false
    return this.isProduction()
  }

  /**
   * Piso (ms) do tempo de resposta de sign-up/forgot-password/resend-code,
   * para não distinguir conta existente por latência. 0 nos testes.
   */
  getAuthMinResponseMs(): number {
    const raw = this.config.get<string>('AUTH_MIN_RESPONSE_MS')
    if (raw !== undefined && /^\d+$/.test(raw)) return Number(raw)
    return this.isTest() ? 0 : 400
  }

  getLogRules(): string | undefined {
    return this.config.get<string>('LOG_RULES')
  }

  getLogLevel(): LogLevel {
    const level = this.config.get<LogLevel>('LOG_LEVEL')

    if (level) {
      return level
    }

    if (this.isProduction()) {
      return 'warn'
    }

    if (this.isTest()) {
      return 'error'
    }

    return 'debug'
  }

  getCorsOrigins(): string[] {
    const rawOrigins = this.config.get<string>('CORS_ORIGINS')

    if (!rawOrigins || rawOrigins.trim() === '') {
      if (this.isProduction()) {
        throw new BadRequestException(
          'CORS_ORIGINS must be defined in production environment variables'
        )
      }

      return ['http://localhost:3001', 'http://127.0.0.1:3001']
    }

    const origins = rawOrigins
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
    // A API responde com credenciais: `*` em produção refletiria qualquer origem.
    if (this.isProduction() && origins.includes('*')) {
      throw new BadRequestException(
        'CORS_ORIGINS=* is not allowed in production (credentials are enabled)'
      )
    }
    return origins
  }

  /** Saltos de proxy confiáveis (ver `resolveTrustProxyHops`). */
  getTrustProxyHops(): number {
    return resolveTrustProxyHops({
      NODE_ENV: this.getNodeEnv(),
      TRUST_PROXY_HOPS: this.config.get<string>('TRUST_PROXY_HOPS')
    })
  }

  /** Segredo dos proxies do site e do painel; sem ele o `x-preciosas-client-ip` é sempre ignorado. */
  getSiteProxySecret(): string | undefined {
    return this.config.get<string>('SITE_PROXY_SECRET') || undefined
  }

  /** Pedidos que uma cliente pode criar por dia (padrão 20). */
  getOrdersPerCustomerPerDay(): number {
    return positiveInt(
      this.config.get<string>('LEADS_PER_CUSTOMER_PER_DAY'),
      20
    )
  }

  /** Trocas de CEP por dia no PATCH /me (padrão 5). */
  getCepChangesPerCustomerPerDay(): number {
    return positiveInt(
      this.config.get<string>('CEP_CHANGES_PER_CUSTOMER_PER_DAY'),
      5
    )
  }

  getThrottleTtl(): number {
    return this.config.get<number>('THROTTLE_TTL', 60000)
  }

  getThrottleLimit(): number {
    return this.config.get<number>('THROTTLE_LIMIT', 300)
  }

  getCacheTtl(): number {
    return this.config.get<number>('CACHE_TTL', 60000)
  }

  getCacheMax(): number {
    return this.config.get<number>('CACHE_MAX', 100)
  }

  getMediaBucket(): string | undefined {
    return this.config.get<string>('MEDIA_BUCKET') || undefined
  }

  getMediaRegion(): string {
    return this.config.get<string>('MEDIA_REGION') || this.getAwsRegion()
  }

  getMediaPublicBaseUrl(): string | undefined {
    return this.config.get<string>('MEDIA_PUBLIC_BASE_URL') || undefined
  }

  /** Só em dev: endpoint do S3 simulado (path-style, sem credencial real). */
  getMediaEndpoint(): string | undefined {
    return this.config.get<string>('MEDIA_ENDPOINT') || undefined
  }

  /**
   * Só em dev: endpoint do S3 simulado como o BACKEND o enxerga (no Docker o
   * `localhost` do navegador não é o do container). Usado só na exclusão;
   * sem ele vale o `MEDIA_ENDPOINT`.
   */
  getMediaInternalEndpoint(): string | undefined {
    return (
      this.config.get<string>('MEDIA_INTERNAL_ENDPOINT') ||
      this.getMediaEndpoint()
    )
  }

  getDatabaseHost(): string | undefined {
    return this.config.get<string>('DB_HOST')
  }

  getDatabasePort(): number | undefined {
    return this.config.get<number>('DB_PORT')
  }

  getDatabaseUser(): string | undefined {
    return this.config.get<string>('DB_USER')
  }

  getDatabasePassword(): string | undefined {
    return this.config.get<string>('DB_PASSWORD')
  }

  getDatabaseName(): string | undefined {
    return this.config.get<string>('DB_NAME')
  }

  getSuperuserEmail(): string | undefined {
    return this.config.get<string>('SUPERUSER_EMAIL')
  }

  getSuperuserPassword(): string | undefined {
    return this.config.get<string>('SUPERUSER_PASSWORD')
  }

  getSuperuserPhone(): string | undefined {
    return this.config.get<string>('SUPERUSER_PHONE')
  }

  getSuperuserStreet(): string | undefined {
    return this.config.get<string>('SUPERUSER_STREET')
  }

  getSuperuserNumber(): string | undefined {
    return this.config.get<string>('SUPERUSER_NUMBER')
  }

  getSuperuserComplement(): string | undefined {
    return this.config.get<string>('SUPERUSER_COMPLEMENT')
  }

  getSuperuserNeighborhood(): string | undefined {
    return this.config.get<string>('SUPERUSER_NEIGHBORHOOD')
  }

  getSuperuserCity(): string | undefined {
    return this.config.get<string>('SUPERUSER_CITY')
  }

  getSuperuserState(): string | undefined {
    return this.config.get<string>('SUPERUSER_STATE')
  }

  getSuperuserZipCode(): string | undefined {
    return this.config.get<string>('SUPERUSER_ZIPCODE')
  }

  getSuperuserName(): string | undefined {
    return this.config.get<string>('SUPERUSER_NAME')
  }

  getSuperuserSurName(): string | undefined {
    return this.config.get<string>('SUPERUSER_SURNAME')
  }

  getEmailResetPasswordUrl(): string | undefined {
    return this.config.get<string>('EMAIL_RESET_PASSWORD_URL')
  }

  getMailersendApiKey(): string | undefined {
    return this.config.get<string>('MAILERSEND_API_KEY')
  }

  getMailersendApiUrl(): string | undefined {
    return this.config.get<string>('MAILERSEND_API_URL') || undefined
  }

  getEmailFrom(): string | undefined {
    return this.config.get<string>('EMAIL_FROM')
  }

  /** Provedor de e-mail explícito; ausente = decidido pela presença da chave do MailerSend. */
  getEmailProvider(): 'mailersend' | 'ses' | 'log' | undefined {
    return (
      this.config.get<'mailersend' | 'ses' | 'log'>('EMAIL_PROVIDER') ||
      undefined
    )
  }

  getSesConfigurationSet(): string | undefined {
    return this.config.get<string>('SES_CONFIGURATION_SET') || undefined
  }

  getAwsRegion(): string {
    return this.config.get<string>('AWS_REGION') || 'us-east-2'
  }

  /** Conexão Postgres de produção: DATABASE_URL, ou DB_* + SSL (ver postgres-connection.ts). */
  getPostgresConnection(): PostgresConnection {
    const env: Record<string, string | undefined> = {}
    for (const nome of [
      'DATABASE_URL',
      'DB_HOST',
      'DB_PORT',
      'DB_NAME',
      'DB_USER',
      'DB_PASSWORD',
      'DB_SSL',
      'DB_SSL_CA_PATH',
      'DB_SSL_REJECT_UNAUTHORIZED'
    ]) {
      const valor = this.config.get(nome)
      env[nome] = valor === undefined ? undefined : String(valor)
    }
    return buildPostgresConnection(env)
  }

  // Cognito (opcionais por ora; a Fase 2 exige onde precisar)
  getCognitoUserPoolId(): string | undefined {
    return this.config.get<string>('COGNITO_USER_POOL_ID') || undefined
  }

  getCognitoIssuer(): string | undefined {
    return this.config.get<string>('COGNITO_ISSUER') || undefined
  }

  getCognitoBackendClientId(): string | undefined {
    return this.config.get<string>('COGNITO_BACKEND_CLIENT_ID') || undefined
  }

  getCognitoBackendClientSecret(): string | undefined {
    return this.config.get<string>('COGNITO_BACKEND_CLIENT_SECRET') || undefined
  }

  // Geocodificação (opcionais)
  getGeocodingProvider(): 'fixed' | 'aws' | undefined {
    return this.config.get<'fixed' | 'aws'>('GEOCODING_PROVIDER') || undefined
  }

  getLocationPlaceIndex(): string | undefined {
    return this.config.get<string>('LOCATION_PLACE_INDEX') || undefined
  }

  getCognitoProvider(): 'aws' | 'fake' | 'local' | undefined {
    return (
      this.config.get<'aws' | 'fake' | 'local'>('COGNITO_PROVIDER') || undefined
    )
  }

  getCognitoEndpoint(): string | undefined {
    return this.config.get<string>('COGNITO_ENDPOINT') || undefined
  }

  // Cofre de CPF (opcionais por ora)
  getCpfKmsKeyId(): string | undefined {
    return this.config.get<string>('CPF_KMS_KEY_ID') || undefined
  }

  getCpfHashKey(): string | undefined {
    return this.config.get<string>('CPF_HASH_KEY') || undefined
  }

  getCpfVaultKey(): string | undefined {
    return this.config.get<string>('CPF_VAULT_KEY') || undefined
  }

  getCpfVaultProvider(): string | undefined {
    return this.config.get<string>('CPF_VAULT_PROVIDER') || undefined
  }
}
