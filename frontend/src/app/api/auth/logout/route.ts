import { NextRequest, NextResponse } from 'next/server'
import { AUTH_TOKEN_COOKIE } from '@/lib/auth-cookie'
import { backendUrl, clientIpHeaders } from '@/lib/backend-server'
import { rejectForeignOrigin } from '@/lib/write-guard'

// Revoga a sessão no backend e apaga o cookie do painel. Se o backend não
// responder, o cookie sai do mesmo jeito.
export async function POST(request: NextRequest) {
  const rejected = rejectForeignOrigin(request)
  if (rejected) return rejected

  const token = request.cookies.get(AUTH_TOKEN_COOKIE)?.value
  if (token) {
    await fetch(`${backendUrl()}/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...clientIpHeaders(request)
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000)
    }).catch(() => undefined)
  }

  const response = new NextResponse(null, { status: 204 })
  response.cookies.set(AUTH_TOKEN_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  })

  return response
}
