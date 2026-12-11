import { type NextRequest, NextResponse } from 'next/server'

// Lido a cada requisição (não congela no build).
function backendUrl() {
  return (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    ''
  )
}

const UPSTREAM_TIMEOUT_MS = 15000

// Corpo máximo repassado ao backend (os formulários do site são minúsculos).
const MAX_BODY_BYTES = 64 * 1024

// Saltos de proxy confiáveis à frente do site (CDN/balanceador): o IP do
// cliente é o `n`-ésimo contado do fim do X-Forwarded-For (o começo da lista é
// forjável). Padrão 1.
function trustedHops() {
  const raw = process.env.TRUST_PROXY_HOPS
  return raw && /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : 1
}

// IP real do cliente para os limites de taxa do backend. Só vale com
// SITE_PROXY_SECRET configurado (o backend ignora o cabeçalho sem o segredo).
function clientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  if (!forwarded) return null
  const parts = forwarded
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const ip = parts[parts.length - trustedHops()]
  // Formato simples de IPv4/IPv6; o backend valida de novo.
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null
}

// O site só fala com a API pública: nunca vira proxy do painel.
const ALLOWED_PREFIX = 'public/v1/'

type RouteParams = { params: Promise<{ path: string[] }> }

// Prefixo público do proxy: o navegador enxerga o backend por aqui.
const PROXY_PREFIX = '/api/backend'

// Conta, perfil, pedidos e a cotação do carrinho (depende da cliente logada e
// do cupom) são por pessoa: nunca entram em cache (navegador, CDN ou o cache de
// dados do Next).
const NO_STORE_PREFIXES = [
  'public/v1/auth',
  'public/v1/me',
  'public/v1/orders',
  'public/v1/cart'
]

// Só a cotação do carrinho repassa o Cache-Control do backend (`private,
// no-store`); nas demais o proxy força `no-store`.
const FORWARD_CACHE_CONTROL_PREFIX = 'public/v1/cart'

function isNoStore(path: string[]) {
  const joined = path.join('/')
  return NO_STORE_PREFIXES.some(
    (prefix) => joined === prefix || joined.startsWith(`${prefix}/`)
  )
}

function withNoStore<T extends Response>(response: T, path: string[]): T {
  if (isNoStore(path) && !response.headers.has('cache-control'))
    response.headers.set('cache-control', 'no-store')
  return response
}

// O backend emite `Path=/public/v1/auth` (cookie de refresh); no navegador o
// caminho real passa pelo proxy. `Path=/` fica como está. `Domain` sai: o
// cookie vale só para o host do site. HttpOnly, Secure, SameSite e Max-Age
// seguem como o backend mandou.
// (Sem `export`: um route handler do Next só pode exportar métodos HTTP.)
function rewriteSetCookie(cookie: string): string {
  return cookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => !/^domain\s*=/i.test(part))
    .map((part) => {
      const match = /^path\s*=\s*(.*)$/i.exec(part)
      if (match?.[1].startsWith('/public/')) {
        return `Path=${PROXY_PREFIX}${match[1]}`
      }
      return part
    })
    .join('; ')
}

function tooLarge(path: string[]) {
  return withNoStore(
    NextResponse.json(
      { message: 'Requisição grande demais.' },
      { status: 413 }
    ),
    path
  )
}

function notFound() {
  return NextResponse.json({ message: 'Não encontrado.' }, { status: 404 })
}

// Repassa a requisição do navegador ao backend (método, query, corpo,
// content-type e cookie do próprio site) e devolve status, content-type e
// set-cookie. Não lê nem anexa o cookie/token do admin.
async function proxy(request: NextRequest, { params }: RouteParams) {
  const { path } = await params
  const relative = path.map(encodeURIComponent).join('/')

  // O Next já decodifica os segmentos (%2F vira "/" dentro de um só segmento):
  // rejeita qualquer segmento que possa mudar o caminho após a normalização.
  if (
    !`${path.join('/')}/`.startsWith(ALLOWED_PREFIX) ||
    path.some(
      (segment) =>
        segment === '' ||
        segment === '.' ||
        segment === '..' ||
        /[/\\%]/.test(segment)
    )
  ) {
    return notFound()
  }

  // Garantia final: a URL montada continua dentro de /public/v1/.
  const target = new URL(`${backendUrl()}/${relative}${request.nextUrl.search}`)
  if (!target.pathname.startsWith(`/${ALLOWED_PREFIX}`)) {
    return notFound()
  }

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) return tooLarge(path)

  const body = ['GET', 'HEAD'].includes(request.method)
    ? undefined
    : await request.text()
  if (body && Buffer.byteLength(body) > MAX_BODY_BYTES) return tooLarge(path)
  const headers: Record<string, string> = {}
  const contentType = request.headers.get('content-type')
  const cookie = request.headers.get('cookie')

  if (body && contentType) {
    headers['content-type'] = contentType
  }

  if (cookie) {
    headers.cookie = cookie
  }

  // Origin real do navegador (o backend confere POST/PATCH/DELETE por cookie
  // contra CORS_ORIGINS). Nunca é inventado: sem Origem na requisição, não vai.
  const origin = request.headers.get('origin')
  if (origin) {
    headers.origin = origin
  }

  // Identifica o site perante o backend e informa o IP real do cliente (sem o
  // segredo o backend ignora). Cabeçalhos do cliente nunca são repassados.
  const proxySecret = process.env.SITE_PROXY_SECRET
  const ip = proxySecret ? clientIp(request) : null
  if (proxySecret && ip) {
    headers['x-preciosas-proxy-secret'] = proxySecret
    headers['x-preciosas-client-ip'] = ip
  }

  let backendResponse: Response
  try {
    backendResponse = await fetch(target.toString(), {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    })
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    return withNoStore(
      NextResponse.json(
        {
          message: timedOut
            ? 'O servidor demorou para responder. Tente de novo.'
            : 'Não foi possível falar com o servidor. Tente de novo.'
        },
        { status: timedOut ? 504 : 502 }
      ),
      path
    )
  }

  const responseHeaders = new Headers()
  const responseType = backendResponse.headers.get('content-type')

  if (responseType) {
    responseHeaders.set('content-type', responseType)
  }

  const cacheControl = backendResponse.headers.get('cache-control')
  if (cacheControl && path.join('/').startsWith(FORWARD_CACHE_CONTROL_PREFIX)) {
    responseHeaders.set('cache-control', cacheControl)
  }

  // 429: o navegador/site decide quando tentar de novo pelo Retry-After (só números).
  const retryAfter = backendResponse.headers.get('retry-after')
  if (retryAfter && /^\d{1,7}$/.test(retryAfter)) {
    responseHeaders.set('retry-after', retryAfter)
  }

  for (const cookieValue of backendResponse.headers.getSetCookie()) {
    responseHeaders.append('set-cookie', rewriteSetCookie(cookieValue))
  }

  // Só content-type, retry-after, set-cookie e (na cotação) cache-control atravessam: cabeçalhos hop-by-hop
  // (connection, keep-alive, transfer-encoding...) nunca são repassados.
  if (backendResponse.status === 204 || backendResponse.status === 304) {
    return withNoStore(
      new NextResponse(null, {
        status: backendResponse.status,
        headers: responseHeaders
      }),
      path
    )
  }

  return withNoStore(
    new NextResponse(await backendResponse.arrayBuffer(), {
      status: backendResponse.status,
      headers: responseHeaders
    }),
    path
  )
}

export async function GET(request: NextRequest, context: RouteParams) {
  return proxy(request, context)
}

export async function POST(request: NextRequest, context: RouteParams) {
  return proxy(request, context)
}

export async function PUT(request: NextRequest, context: RouteParams) {
  return proxy(request, context)
}

export async function PATCH(request: NextRequest, context: RouteParams) {
  return proxy(request, context)
}

export async function DELETE(request: NextRequest, context: RouteParams) {
  return proxy(request, context)
}
