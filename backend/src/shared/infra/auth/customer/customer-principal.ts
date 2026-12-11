/** Cliente autenticado pelo Cognito (distinto do `UserPayload` interno). */
export interface CustomerPrincipal {
  sub: string
  email?: string
}

export const CUSTOMER_SESSION_COOKIE = 'preciosas_session'
export const CUSTOMER_REFRESH_COOKIE = 'preciosas_refresh'
/** Caminho do cookie de refresh: só as rotas de auth o recebem. */
export const CUSTOMER_REFRESH_COOKIE_PATH = '/public/v1/auth'
/** Cabeçalho de clientes sem cookie (app futuro): tokens no corpo, sem Origin. */
export const CLIENT_MODE_HEADER = 'x-preciosas-client'

interface RequestLike {
  headers: Record<string, string | string[] | undefined>
  cookies?: Record<string, string | undefined>
}

const header = (req: RequestLike, name: string): string | undefined => {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/** Lê um cookie pelo plugin do Fastify ou, sem ele, direto do cabeçalho. */
export function readCookie(req: RequestLike, name: string): string | undefined {
  const parsed = req.cookies?.[name]
  if (parsed) return parsed
  const raw = header(req, 'cookie')
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const index = part.indexOf('=')
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim()) || undefined
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

/** Token do `Authorization: Bearer`, se houver. */
export function readBearer(req: RequestLike): string | undefined {
  const value = header(req, 'authorization')
  const match = value?.match(/^Bearer\s+(\S+)$/i)
  return match?.[1]
}

/** Cliente sem cookie (cabeçalho `X-Preciosas-Client: bearer`). */
export function isBearerClient(req: RequestLike): boolean {
  return header(req, CLIENT_MODE_HEADER)?.toLowerCase() === 'bearer'
}

export function hasCustomerCookies(req: RequestLike): boolean {
  return (
    !!readCookie(req, CUSTOMER_SESSION_COOKIE) ||
    !!readCookie(req, CUSTOMER_REFRESH_COOKIE)
  )
}
