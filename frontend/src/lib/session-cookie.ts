// Só para as rotas de servidor do painel: o Set-Cookie do backend não chega ao
// navegador, então o token é extraído e regravado no domínio do painel.
import type { NextResponse } from 'next/server'
import { AUTH_TOKEN_COOKIE } from '@/lib/auth-cookie'

export function backendSessionToken(backendResponse: Response) {
  return backendResponse.headers
    .getSetCookie()
    .find((raw) => raw.startsWith(`${AUTH_TOKEN_COOKIE}=`))
    ?.split(';')[0]
    .slice(AUTH_TOKEN_COOKIE.length + 1)
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(AUTH_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/'
  })
}
