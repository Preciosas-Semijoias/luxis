// Chaves que nunca podem aparecer em log (dado pessoal ou credencial).
const SENSITIVE_KEYS = [
  'cpf',
  'email',
  'phone',
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'newPassword',
  'code',
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
  // dado pessoal de cliente/revendedora (corpo, retorno e objetos logados)
  'cep',
  'name',
  'surname',
  'address',
  'residence',
  'lat',
  'lng'
]

// Caminho Pino para `key` sob `prefix` (chave com hífen exige colchetes).
const at = (prefix: string, key: string) => {
  const bare = /^[A-Za-z_$][\w$]*$/.test(key)
  if (!prefix) return bare ? key : `["${key}"]`
  return bare ? `${prefix}.${key}` : `${prefix}["${key}"]`
}

/**
 * Caminhos do `redact` do Pino: cabeçalhos da requisição/resposta, corpo e
 * query, e as chaves sensíveis no topo e aninhadas (até 3 níveis: o Pino não
 * tem curinga de profundidade ilimitada).
 */
export const LOG_REDACT_PATHS: string[] = [
  ...['req.headers', 'res.headers', 'req.body', 'req.query'].flatMap((prefix) =>
    SENSITIVE_KEYS.map((k) => at(prefix, k))
  ),
  ...SENSITIVE_KEYS.flatMap((k) => [
    at('', k),
    at('*', k),
    at('*.*', k),
    at('*.*.*', k)
  ])
]

export const LOG_REDACT = {
  paths: LOG_REDACT_PATHS,
  censor: '[Redacted]'
}
