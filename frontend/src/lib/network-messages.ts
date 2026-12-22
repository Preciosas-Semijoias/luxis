// Mensagens de rede/erro usadas fora de componentes React (api-client, store).
// O texto vem do namespace "Network" do next-intl; NetworkMessagesRegistrar
// registra a versão do idioma atual. Os padrões abaixo (pt) valem até lá.
export type NetworkMessages = {
  serverWaking: string
  sessionExpired: string
  forbidden: string
  notFound: string
  tooManyRequests: string
  validation: string
  conflict: string
  server: string
  timeout: string
}

const defaults: NetworkMessages = {
  serverWaking: 'O servidor está acordando, pode levar até 1 minuto.',
  sessionExpired: 'Sua sessão expirou. Entre novamente.',
  forbidden: 'Você não tem permissão para fazer isso.',
  notFound: 'Não encontramos o que você procura.',
  tooManyRequests: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  validation: 'Confira os dados informados e tente de novo.',
  conflict: 'Não foi possível concluir. Atualize a página e tente de novo.',
  server: 'Não foi possível falar com o servidor. Tente de novo.',
  timeout: 'O servidor demorou para responder. Tente de novo.'
}

let current: NetworkMessages = defaults

export function setNetworkMessages(messages: NetworkMessages) {
  current = messages
}

export function getNetworkMessages(): NetworkMessages {
  return current
}

const TECHNICAL =
  /^(forbidden|unauthorized|bad request|not found|internal server error|conflict|unprocessable entity|too many requests|service unavailable|bad gateway|gateway timeout)/i

// Texto que o servidor não traduziu (ex.: regras padrão do class-validator).
const ENGLISH =
  /\b(must|should|cannot|not|invalid|only|is|required|failed|denied|defined)\b/i

/** Primeiro texto do servidor que serve para o usuário; a validação vem em lista. */
function backendText(data: unknown): string | undefined {
  const message = (data as { message?: unknown } | undefined)?.message
  return (Array.isArray(message) ? message : [message])
    .filter((text): text is string => typeof text === 'string')
    .map((text) => text.trim())
    .find((text) => text && !TECHNICAL.test(text) && !ENGLISH.test(text))
}

/** Texto amigável para um status HTTP. `preferBackend401` serve ao login. */
export function friendlyErrorMessage(
  status: number,
  data?: unknown,
  options: { preferBackend401?: boolean } = {}
): string {
  const m = current
  const text = backendText(data)

  if (status === 401) {
    return options.preferBackend401 && text ? text : m.sessionExpired
  }
  if (status === 403) return text ?? m.forbidden
  if (status === 404) return text ?? m.notFound
  if (status === 429) return m.tooManyRequests
  if (status === 409) return text ?? m.conflict
  if (status === 400 || status === 422) return text ?? m.validation
  if (status === 408) return m.timeout
  return m.server
}
