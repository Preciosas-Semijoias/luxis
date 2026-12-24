import { z } from 'zod'

// 32 bytes em base64 (é o que o Terraform grava no SSM)
const chave32Base64 = z
  .string()
  .refine(
    (v) =>
      /^[A-Za-z0-9+/]+={0,2}$/.test(v) &&
      Buffer.from(v, 'base64').length === 32,
    'esperado 32 bytes em base64'
  )

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production', 'spec']),
  DATABASE_URL: z.string().url().optional(),
  PORT: z.coerce.number().default(3000),
  JWT_SECRET: z.string().min(1),
  JWT_EXPIRATION_TIME: z.string().optional(),
  AUTH_COOKIE_NAME: z.string().optional(),
  // Rotina que apaga contas de cliente não confirmadas há > 7 dias (padrão: só em produção)
  CUSTOMER_PURGE_ENABLED: z.enum(['true', 'false']).optional(),
  // Rotina que apaga favoritos anônimos sem uso há 12 meses (padrão: só em produção)
  FAVORITES_PURGE_ENABLED: z.enum(['true', 'false']).optional(),
  // Rotina que expira pedidos NEW (> 14 dias) e apaga pedidos com > 24 meses (padrão: só em produção)
  LEAD_RETENTION_ENABLED: z.enum(['true', 'false']).optional(),
  // Piso do tempo de resposta das rotas anti-enumeração, em ms (padrão 400; 0 em teste)
  AUTH_MIN_RESPONSE_MS: z.string().regex(/^\d+$/).optional(),
  LOG_RULES: z.string().optional(),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .optional(),
  CORS_ORIGINS: z.string().optional(),
  THROTTLE_TTL: z.string().transform(Number).optional(),
  THROTTLE_LIMIT: z.string().transform(Number).optional(),
  AUTH_THROTTLE_LIMIT: z.string().transform(Number).optional(),
  CACHE_TTL: z.string().transform(Number).optional(),
  CACHE_MAX: z.string().transform(Number).optional(),
  MEDIA_BUCKET: z.string().optional(),
  MEDIA_REGION: z.string().optional(),
  MEDIA_PUBLIC_BASE_URL: z.string().url().optional(),
  MEDIA_ENDPOINT: z.string().url().optional(),
  MEDIA_INTERNAL_ENDPOINT: z.string().url().optional(),
  DB_HOST: z.string().optional(),
  DB_PORT: z.string().transform(Number).optional(),
  DB_USER: z.string().optional(),
  DB_PASSWORD: z.string().optional(),
  DB_SYNCHRONIZE: z.enum(['true', 'false']).optional(),
  DB_NAME: z.string().optional(),
  SUPERUSER_NAME: z.string().optional(),
  SUPERUSER_SURNAME: z.string().optional(),
  SUPERUSER_EMAIL: z.string().email().optional(),
  SUPERUSER_PASSWORD: z.string().optional(),
  SUPERUSER_PHONE: z.string().optional(),
  EMAIL_USER: z.string().optional(),
  EMAIL_PASSWORD: z.string().optional(),
  EMAIL_HOST: z.string().optional(),
  EMAIL_PORT: z.string().transform(Number).optional(),
  EMAIL_RESET_PASSWORD_URL: z.string().url().optional(),
  MAILERSEND_API_KEY: z.string().optional(),
  MAILERSEND_API_URL: z.string().url().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['mailersend', 'ses', 'log']).optional(),
  SES_CONFIGURATION_SET: z.string().optional(),
  AWS_REGION: z.string().optional(),
  // SSL do banco em produção (ver postgres-connection.ts)
  DB_SSL: z.enum(['true', 'false']).optional(),
  DB_SSL_CA_PATH: z.string().optional(),
  DB_SSL_REJECT_UNAUTHORIZED: z.enum(['true', 'false']).optional(),
  // Variáveis injetadas pela infra (Terraform, módulo backend). Opcionais por ora:
  // a Fase 2 as torna obrigatórias onde forem usadas.
  COGNITO_USER_POOL_ID: z
    .string()
    .regex(
      /^(?:[a-z]{2}-[a-z]+-\d|local)_[A-Za-z0-9]+$/,
      'formato <regiao>_<id> (ou local_<id> no cognito-local)'
    )
    .optional(),
  COGNITO_ISSUER: z
    .string()
    .regex(
      /^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com\/[A-Za-z0-9_-]+$/,
      'formato https://cognito-idp.<regiao>.amazonaws.com/<pool>'
    )
    .optional(),
  COGNITO_BACKEND_CLIENT_ID: z.string().min(1).optional(),
  COGNITO_BACKEND_CLIENT_SECRET: z.string().min(1).optional(),
  // aws | fake | local; sem valor: fake se não houver COGNITO_USER_POOL_ID, senão aws
  COGNITO_PROVIDER: z.enum(['aws', 'fake', 'local']).optional(),
  // Só para COGNITO_PROVIDER=local (ex.: cognito-local em http://localhost:9229)
  COGNITO_ENDPOINT: z.string().url().optional(),
  // UUID, alias/<nome> ou ARN de chave/alias
  CPF_KMS_KEY_ID: z
    .string()
    .regex(
      /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|alias\/[\w/-]+|arn:aws[\w-]*:kms:[a-z0-9-]+:\d{12}:(key\/[0-9a-f-]{36}|alias\/[\w/-]+))$/,
      'UUID, alias/<nome> ou ARN do KMS'
    )
    .optional(),
  // Geocodificação por CEP: ausente = fixed em dev/test, aws em produção
  GEOCODING_PROVIDER: z.enum(['fixed', 'aws']).optional(),
  // Nome do índice de lugares do Amazon Location (sem ele, o aws usa a tabela por UF)
  LOCATION_PLACE_INDEX: z.string().min(1).optional(),
  CPF_HASH_KEY: chave32Base64.optional(),
  CPF_VAULT_KEY: chave32Base64.optional(),
  // Adaptador do cofre de CPF; ausente = local fora de produção (em produção é erro no uso)
  CPF_VAULT_PROVIDER: z.enum(['local', 'kms']).optional(),
  // Saltos de proxy confiáveis (Caddy) para o IP do cliente; padrão 1 em produção, 0 fora dela
  TRUST_PROXY_HOPS: z.string().regex(/^\d+$/).optional(),
  // Segredo que os servidores do site e do painel enviam em x-preciosas-proxy-secret para o backend aceitar x-preciosas-client-ip
  SITE_PROXY_SECRET: z.string().min(16).optional(),
  // Limites diários por cliente (padrões em código): pedidos criados e trocas de CEP no PATCH /me
  LEADS_PER_CUSTOMER_PER_DAY: z.string().regex(/^\d+$/).optional(),
  CEP_CHANGES_PER_CUSTOMER_PER_DAY: z.string().regex(/^\d+$/).optional()
})

export type EnvVars = z.infer<typeof envSchema>

/**
 * Configurações que em produção não podem cair em silêncio no modo de dev:
 * Cognito fake, cofre de CPF sem provedor, geocodificação fixa, CORS `*`
 * (a API responde com credenciais). Devolve as mensagens de erro (vazio = ok).
 */
export function productionConfigErrors(env: EnvVars): string[] {
  if (env.NODE_ENV !== 'production') return []
  const errors: string[] = []

  const cognito =
    env.COGNITO_PROVIDER ?? (env.COGNITO_USER_POOL_ID ? 'aws' : 'fake')
  if (cognito === 'fake') {
    errors.push(
      'COGNITO_PROVIDER=fake (ou sem pool) não é permitido em produção'
    )
  } else if (cognito === 'local') {
    errors.push('COGNITO_PROVIDER=local não é permitido em produção')
  } else {
    if (!env.COGNITO_USER_POOL_ID)
      errors.push('COGNITO_USER_POOL_ID é obrigatório')
    if (!env.COGNITO_BACKEND_CLIENT_ID)
      errors.push('COGNITO_BACKEND_CLIENT_ID é obrigatório')
  }

  if (!env.CPF_VAULT_PROVIDER) {
    errors.push('CPF_VAULT_PROVIDER é obrigatório em produção (kms ou local)')
  } else if (env.CPF_VAULT_PROVIDER === 'kms' && !env.CPF_KMS_KEY_ID) {
    errors.push('CPF_VAULT_PROVIDER=kms exige CPF_KMS_KEY_ID')
  } else if (env.CPF_VAULT_PROVIDER === 'local' && !env.CPF_VAULT_KEY) {
    errors.push('CPF_VAULT_PROVIDER=local exige CPF_VAULT_KEY')
  }

  if (env.GEOCODING_PROVIDER === 'fixed') {
    errors.push('GEOCODING_PROVIDER=fixed não é permitido em produção')
  }

  const origins = (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim())
  if (origins.includes('*')) {
    errors.push(
      'CORS_ORIGINS=* não é permitido em produção (a API usa credenciais)'
    )
  }
  return errors
}

export function validateEnv(raw: Record<string, unknown>): EnvVars {
  const parsed = envSchema.safeParse(raw)

  if (!parsed.success) {
    console.error('[❌] Invalid environment variables:')
    console.error(parsed.error.format())
    process.exit(1)
  }

  const errors = productionConfigErrors(parsed.data)
  if (errors.length > 0) {
    console.error('[❌] Invalid production configuration:')
    for (const e of errors) console.error(` - ${e}`)
    process.exit(1)
  }

  return parsed.data
}
