import { type NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { routing } from '@/i18n/routing'
import { clientIp } from '@/lib/client-ip'
import { retryAfterSeconds } from '@/lib/page-rate-limit'

const intl = createMiddleware(routing)

// Cada busca (?q=) ou endereço de peça novo vira uma chamada ao backend; no
// link da revendedora (/r/), toda visita consulta o link.
const CATALOG_PAGE = /^(\/pt-BR)?\/(catalogo|r)(\/|$)/

export default function proxy(request: NextRequest) {
  if (CATALOG_PAGE.test(request.nextUrl.pathname)) {
    const ip = clientIp(request)
    const retryAfter = ip ? retryAfterSeconds(ip) : 0
    if (retryAfter) {
      return new NextResponse(
        'Muitas requisições. Tente de novo em um minuto.',
        {
          status: 429,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'retry-after': String(retryAfter)
          }
        }
      )
    }
  }
  return intl(request)
}

export const config = {
  // Fora: API (proxy), internos do Next e qualquer arquivo com extensão. As demais
  // entradas incluem a peça cujo endereço tem ponto.
  matcher: [
    '/((?!api|_next|_vercel|.*\\..*).*)',
    '/catalogo/:path*',
    '/pt-BR/catalogo/:path*',
    '/r/:path*',
    '/pt-BR/r/:path*'
  ]
}
