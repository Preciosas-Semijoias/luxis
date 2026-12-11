// Prepara o cognito-local (Cognito simulado) para o desenvolvimento.
//
//   node dev/cognito-local-setup.mjs            grava o endereço do container (backend no Docker)
//   node dev/cognito-local-setup.mjs --host     grava localhost (backend rodando no host)
//
// Idempotente: reaproveita o user pool e os clientes se já existirem. Cria o
// pool `preciosas-dev` (login por e-mail) e os clientes `preciosas-backend` (com
// segredo, USER_PASSWORD_AUTH) e `preciosas-app` (sem segredo). Grava as variáveis
// COGNITO_* em backend/.env.development (ignorado pelo git). O segredo do
// cliente NUNCA é impresso; só vai para esse arquivo.
//
// Tudo aqui é só para desenvolvimento. Detalhes em docs/DEVELOPMENT.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CognitoIdentityProviderClient,
  CreateUserPoolClientCommand,
  CreateUserPoolCommand,
  DescribeUserPoolClientCommand,
  ListUserPoolClientsCommand,
  ListUserPoolsCommand
} from '@aws-sdk/client-cognito-identity-provider'

export const POOL_NAME = 'preciosas-dev'
export const BACKEND_CLIENT = 'preciosas-backend'
export const APP_CLIENT = 'preciosas-app'

/** Garante pool e clientes; devolve os ids e o segredo do cliente do backend. */
export async function ensureCognitoLocal(client) {
  const pools = await client.send(new ListUserPoolsCommand({ MaxResults: 60 }))
  let pool = pools.UserPools?.find((p) => p.Name === POOL_NAME)
  if (!pool) {
    const created = await client.send(
      new CreateUserPoolCommand({
        PoolName: POOL_NAME,
        UsernameAttributes: ['email'],
        AutoVerifiedAttributes: ['email'],
        Policies: {
          PasswordPolicy: {
            MinimumLength: 8,
            RequireLowercase: true,
            RequireUppercase: true,
            RequireNumbers: true,
            RequireSymbols: false
          }
        }
      })
    )
    pool = created.UserPool
  }
  const userPoolId = pool.Id

  const listed = await client.send(
    new ListUserPoolClientsCommand({ UserPoolId: userPoolId, MaxResults: 60 })
  )
  const byName = (name) => listed.UserPoolClients?.find((c) => c.ClientName === name)

  const ensureClient = async (name, generateSecret, flows) => {
    const found = byName(name)
    if (found) return found.ClientId
    const created = await client.send(
      new CreateUserPoolClientCommand({
        UserPoolId: userPoolId,
        ClientName: name,
        GenerateSecret: generateSecret,
        ExplicitAuthFlows: flows
      })
    )
    return created.UserPoolClient.ClientId
  }

  const backendClientId = await ensureClient(BACKEND_CLIENT, true, [
    'ALLOW_USER_PASSWORD_AUTH',
    'ALLOW_REFRESH_TOKEN_AUTH'
  ])
  const appClientId = await ensureClient(APP_CLIENT, false, [
    'ALLOW_USER_SRP_AUTH',
    'ALLOW_REFRESH_TOKEN_AUTH'
  ])

  const described = await client.send(
    new DescribeUserPoolClientCommand({
      UserPoolId: userPoolId,
      ClientId: backendClientId
    })
  )
  const backendClientSecret = described.UserPoolClient?.ClientSecret
  if (!backendClientSecret) {
    throw new Error(
      `O cliente ${BACKEND_CLIENT} existe sem segredo. Apague o volume .cognito (docker compose down; rm -rf .cognito) e rode de novo.`
    )
  }
  return { userPoolId, backendClientId, appClientId, backendClientSecret }
}

/** Atualiza (ou acrescenta) chaves num arquivo .env sem mexer nas demais linhas. */
export function upsertEnv(content, vars) {
  const lines = content === '' ? [] : content.replace(/\n$/, '').split('\n')
  const pending = new Map(Object.entries(vars))
  const out = lines.map((line) => {
    const key = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1]
    if (key && pending.has(key)) {
      const value = pending.get(key)
      pending.delete(key)
      return `${key}=${value}`
    }
    return line
  })
  for (const [key, value] of pending) out.push(`${key}=${value}`)
  return `${out.join('\n')}\n`
}

async function waitFor(client, tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      await client.send(new ListUserPoolsCommand({ MaxResults: 1 }))
      return
    } catch (error) {
      if (i === tries - 1) throw error
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const setupEndpoint = process.env.COGNITO_LOCAL_URL || 'http://localhost:9229'
  const backendEndpoint = process.argv.includes('--host')
    ? setupEndpoint
    : process.env.COGNITO_LOCAL_BACKEND_URL || 'http://cognito-local:9229'

  const client = new CognitoIdentityProviderClient({
    region: 'us-east-2',
    endpoint: setupEndpoint,
    // O cognito-local não valida credenciais
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' }
  })
  await waitFor(client)
  const ids = await ensureCognitoLocal(client)

  const envFile = resolve(root, 'backend/.env.development')
  const current = existsSync(envFile) ? readFileSync(envFile, 'utf8') : ''
  writeFileSync(
    envFile,
    upsertEnv(current, {
      COGNITO_PROVIDER: 'local',
      COGNITO_ENDPOINT: backendEndpoint,
      COGNITO_USER_POOL_ID: ids.userPoolId,
      COGNITO_BACKEND_CLIENT_ID: ids.backendClientId,
      COGNITO_BACKEND_CLIENT_SECRET: ids.backendClientSecret
    })
  )

  console.log('\ncognito-local pronto (variáveis gravadas em backend/.env.development)')
  console.log(`  COGNITO_PROVIDER=local`)
  console.log(`  COGNITO_ENDPOINT=${backendEndpoint}`)
  console.log(`  COGNITO_USER_POOL_ID=${ids.userPoolId}`)
  console.log(`  COGNITO_BACKEND_CLIENT_ID=${ids.backendClientId}`)
  console.log('  COGNITO_BACKEND_CLIENT_SECRET=<gravado no arquivo, não impresso>')
  console.log(`  cliente do app (sem segredo): ${ids.appClientId}`)
  console.log('  Códigos de confirmação aparecem nos logs: docker compose logs cognito-local\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\nFalha ao preparar o cognito-local: ${error.message}`)
    console.error('Ele está de pé? docker compose up -d --wait cognito-local\n')
    process.exit(1)
  })
}
