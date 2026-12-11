import createMiddleware from 'next-intl/middleware'
import { routing } from '@/lib/i18n/routing'
import { AUTH_TOKEN_COOKIE } from '@/lib/auth-cookie'
import { NextRequest } from 'next/server'

type JwtPayload = {
  exp?: number
  role?: string
  status?: string
}

const intlMiddleware = createMiddleware({
  ...routing,
  localeDetection: true
})

function decodeBase64Url(value: string): string | null {
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      '='
    )

    return atob(padded)
  } catch {
    return null
  }
}

function parseJwtPayload(token: string): JwtPayload | null {
  const parts = token.split('.')

  if (parts.length < 2) {
    return null
  }

  const decoded = decodeBase64Url(parts[1])

  if (!decoded) {
    return null
  }

  try {
    return JSON.parse(decoded) as JwtPayload
  } catch {
    return null
  }
}

function isJwtExpired(payload: JwtPayload | null): boolean {
  if (!payload?.exp) {
    return false
  }

  return payload.exp * 1000 <= Date.now()
}

function stripLocaleFromPath(pathname: string) {
  const segments = pathname.split('/').filter(Boolean)
  const maybeLocale = segments[0]

  if (maybeLocale && routing.locales.includes(maybeLocale as 'en' | 'pt')) {
    const rest = segments.slice(1)
    return '/' + rest.join('/')
  }

  return pathname
}

function withLocalePrefix(request: NextRequest, targetPath: string) {
  const segments = request.nextUrl.pathname.split('/').filter(Boolean)
  const maybeLocale = segments[0]
  const locale = routing.locales.includes(maybeLocale as 'en' | 'pt')
    ? maybeLocale
    : routing.defaultLocale
  // Always prefix the locale to target paths to keep redirects
  // consistent with `localePrefix: 'always'` in routing.ts.
  const localizedPath = `/${locale}${targetPath}`

  return new URL(localizedPath, request.url)
}

function isMockApiEnabled() {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_PRECIOSAS_MOCK_API === 'true'
  )
}

// Papéis que entram na área administrativa (/home). ASSISTANT é o "Suporte":
// entra, mas só vê o que o backend permite (veja lib/permissions.ts).
const ADMIN_AREA_ROLES = ['ADMIN', 'ASSISTANT']

function isAdminAreaRole(role: string | undefined) {
  return role !== undefined && ADMIN_AREA_ROLES.includes(role)
}

interface MiddlewareContext {
  request: NextRequest
  pathname: string
  isAuthenticated: boolean
  isActive: boolean
  role: string | undefined
}

interface RouteStrategy {
  matches(ctx: MiddlewareContext): boolean
  handle(ctx: MiddlewareContext): Response
}

class AdminAreaStrategy implements RouteStrategy {
  matches({ pathname, isAuthenticated, isActive, role }: MiddlewareContext) {
    const isAdminArea = pathname === '/home' || pathname.startsWith('/home/')
    return (
      isAdminArea && (!isAuthenticated || !isActive || !isAdminAreaRole(role))
    )
  }

  handle({ request }: MiddlewareContext) {
    return Response.redirect(withLocalePrefix(request, '/admin-login'))
  }
}

class ResellerAreaStrategy implements RouteStrategy {
  matches({ pathname, isAuthenticated, isActive, role }: MiddlewareContext) {
    const isResellerArea =
      pathname === '/my-space' || pathname.startsWith('/my-space/')
    return (
      isResellerArea && (!isAuthenticated || !isActive || role !== 'RESELLER')
    )
  }

  handle({ request }: MiddlewareContext) {
    return Response.redirect(withLocalePrefix(request, '/login'))
  }
}

class AdminLoginRedirectStrategy implements RouteStrategy {
  matches({ pathname, isAuthenticated, isActive, role }: MiddlewareContext) {
    return (
      isAuthenticated &&
      isActive &&
      pathname === '/admin-login' &&
      isAdminAreaRole(role)
    )
  }

  handle({ request }: MiddlewareContext) {
    return Response.redirect(withLocalePrefix(request, '/home'))
  }
}

class ResellerLoginRedirectStrategy implements RouteStrategy {
  matches({ pathname, isAuthenticated, isActive, role }: MiddlewareContext) {
    return (
      isAuthenticated &&
      isActive &&
      pathname === '/login' &&
      role === 'RESELLER'
    )
  }

  handle({ request }: MiddlewareContext) {
    return Response.redirect(withLocalePrefix(request, '/my-space'))
  }
}

class RootRedirectStrategy implements RouteStrategy {
  matches({ pathname, isAuthenticated, isActive, role }: MiddlewareContext) {
    const isRootPath = pathname === '/' || pathname === ''
    return (
      isAuthenticated &&
      isActive &&
      isRootPath &&
      (isAdminAreaRole(role) || role === 'RESELLER')
    )
  }

  handle({ request, role }: MiddlewareContext) {
    if (isAdminAreaRole(role)) {
      return Response.redirect(withLocalePrefix(request, '/home'))
    }
    return Response.redirect(withLocalePrefix(request, '/my-space'))
  }
}

const strategies: RouteStrategy[] = [
  new AdminAreaStrategy(),
  new ResellerAreaStrategy(),
  new AdminLoginRedirectStrategy(),
  new ResellerLoginRedirectStrategy(),
  new RootRedirectStrategy()
]

export function middleware(request: NextRequest) {
  if (isMockApiEnabled()) {
    return intlMiddleware(request)
  }

  const pathname = stripLocaleFromPath(request.nextUrl.pathname)
  const rawToken = request.cookies.get(AUTH_TOKEN_COOKIE)?.value
  const token = rawToken ? decodeURIComponent(rawToken) : null
  const payload = token ? parseJwtPayload(token) : null
  const isAuthenticated = Boolean(token && payload && !isJwtExpired(payload))
  const role = payload?.role
  const status = payload?.status
  const isActive = status === 'ACTIVE'

  const ctx: MiddlewareContext = {
    request,
    pathname,
    isAuthenticated,
    isActive,
    role
  }

  for (const strategy of strategies) {
    if (strategy.matches(ctx)) {
      return strategy.handle(ctx)
    }
  }

  return intlMiddleware(request)
}

export const config = {
  // '/:locale/:path*' was removed: it has no exclusion for _next/_vercel/api,
  // so it matched static asset requests (e.g. /_next/static/...) and let
  // next-intl redirect them to a locale-prefixed path that doesn't exist,
  // causing 404s on CSS/JS chunks in production.
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)']
}
