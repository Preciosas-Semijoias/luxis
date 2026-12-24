import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'crypto'
import { DataSource } from 'typeorm'

/**
 * Cria (ou atualiza) o usuário de banco da aplicação: lê e grava o negócio,
 * mas não é dono de nada. Não desliga gatilho, não muda esquema e, no
 * histórico, só lê e acrescenta. Quem roda é a migração, como administrador.
 */

/**
 * A senha vai para o servidor já como verificador SCRAM: o RDS registra todo
 * DDL (`log_statement=ddl`), e a senha em texto iria parar no log.
 */
function scramVerifier(password: string): string {
  const iterations = 4096
  const salt = randomBytes(16)
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
  const sign = (text: string) =>
    createHmac('sha256', salted).update(text).digest()
  const stored = createHash('sha256').update(sign('Client Key')).digest()
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${stored.toString('base64')}:${sign('Server Key').toString('base64')}`
}

export async function ensureAppRole(
  ds: DataSource,
  user: string,
  password: string
): Promise<void> {
  await ds.transaction(async (manager) => {
    const [quoted] = await manager.query(
      `SELECT format('%I', $1::text) AS role, format('%L', $2::text) AS secret,
              format('%I', current_database()) AS database,
              EXISTS(SELECT 1 FROM pg_roles WHERE rolname = $1) AS found`,
      [user, scramVerifier(password)]
    )
    const { role, secret, database, found } = quoted
    for (const sql of [
      `${found ? 'ALTER' : 'CREATE'} ROLE ${role} LOGIN PASSWORD ${secret}`,
      `GRANT CONNECT ON DATABASE ${database} TO ${role}`,
      `GRANT USAGE ON SCHEMA public TO ${role}`,
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
      // Vale para o que as próximas migrações criarem.
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`,
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${role}`,
      // Na mesma transação: o histórico nunca fica editável pela aplicação.
      `REVOKE ALL ON audit_log, migrations FROM ${role}`,
      `GRANT SELECT, INSERT ON audit_log TO ${role}`,
      `GRANT SELECT ON migrations TO ${role}`,
      `GRANT EXECUTE ON FUNCTION preciosas_purge_audit_log() TO ${role}`
    ]) {
      await manager.query(sql)
    }
  })
}

async function main() {
  const { DB_APP_USER, DB_APP_PASSWORD } = process.env
  if (!DB_APP_USER || !DB_APP_PASSWORD) {
    console.log('Sem DB_APP_USER: a aplicação segue com o usuário atual.')
    return
  }
  const { AppDataSource } = await import('../typeorm-datasource')
  await AppDataSource.initialize()
  try {
    await ensureAppRole(AppDataSource, DB_APP_USER, DB_APP_PASSWORD)
    console.log(`Usuário de banco da aplicação pronto: ${DB_APP_USER}`)
  } finally {
    await AppDataSource.destroy()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(
      'Falha ao preparar o usuário da aplicação:',
      error instanceof Error ? error.message : String(error)
    )
    process.exitCode = 1
  })
}
