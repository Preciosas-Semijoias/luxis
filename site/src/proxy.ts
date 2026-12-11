import createMiddleware from 'next-intl/middleware'
import { routing } from '@/i18n/routing'

export default createMiddleware(routing)

export const config = {
  // Fora: API (proxy), internos do Next e qualquer arquivo com extensão.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
}
