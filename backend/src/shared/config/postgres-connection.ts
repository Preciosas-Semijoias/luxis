import { readFileSync } from 'node:fs'

export type PostgresSsl = false | { rejectUnauthorized: boolean; ca?: string }

export interface PostgresConnection {
  url?: string
  host?: string
  port?: number
  username?: string
  password?: string
  database?: string
  ssl: PostgresSsl
}

type Env = Record<string, string | undefined>

const presente = (v: string | undefined): v is string =>
  v !== undefined && v.trim() !== ''

/**
 * Monta a conexão Postgres de PRODUÇÃO a partir do ambiente (função pura, testada).
 *
 * Precedência: DATABASE_URL (Render) > DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD (ECS/RDS).
 *
 * SSL (sempre ligado, salvo DB_SSL=false, que existe só para teste local):
 * - DB_SSL_CA_PATH: arquivo PEM com a CA (ex.: bundle global do RDS). Carregado e usado com
 *   rejectUnauthorized=true, ou seja, o certificado do servidor é validado.
 * - DB_SSL_REJECT_UNAUTHORIZED=true|false: sobrepõe o padrão acima.
 * - Sem CA e sem override: rejectUnauthorized=false (criptografa, mas não valida o certificado;
 *   mantém a compatibilidade com o Render e com a imagem atual, que não embute o bundle do RDS).
 */
export function buildPostgresConnection(
  env: Env,
  readFile: (path: string) => string = (p) => readFileSync(p, 'utf8')
): PostgresConnection {
  const ssl = montarSsl(env, readFile)

  if (presente(env.DATABASE_URL)) {
    return { url: env.DATABASE_URL, ssl }
  }

  const faltando = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].filter(
    (nome) => !presente(env[nome])
  )
  if (faltando.length > 0) {
    throw new Error(
      `Configuração do banco incompleta em produção: defina DATABASE_URL ou, então, ${faltando.join(', ')}`
    )
  }

  let port = 5432
  if (presente(env.DB_PORT)) {
    port = Number(env.DB_PORT)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`DB_PORT inválida: "${env.DB_PORT}"`)
    }
  }

  return {
    host: env.DB_HOST,
    port,
    database: env.DB_NAME,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl
  }
}

function montarSsl(env: Env, readFile: (path: string) => string): PostgresSsl {
  if (env.DB_SSL === 'false') return false

  let ca: string | undefined
  if (presente(env.DB_SSL_CA_PATH)) {
    try {
      ca = readFile(env.DB_SSL_CA_PATH)
    } catch {
      throw new Error(
        `Não foi possível ler a CA do banco em DB_SSL_CA_PATH (${env.DB_SSL_CA_PATH})`
      )
    }
  }

  const explicito = env.DB_SSL_REJECT_UNAUTHORIZED
  const rejectUnauthorized =
    explicito === 'true'
      ? true
      : explicito === 'false'
        ? false
        : ca !== undefined

  return ca === undefined ? { rejectUnauthorized } : { rejectUnauthorized, ca }
}
