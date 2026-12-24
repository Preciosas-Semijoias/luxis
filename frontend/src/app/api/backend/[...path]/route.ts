import { NextRequest, NextResponse } from 'next/server'
import { applyDevLatency } from '@/lib/dev-latency'
import { cookies } from 'next/headers'
import { AUTH_TOKEN_COOKIE } from '@/lib/auth-cookie'
import { backendSessionToken, setSessionCookie } from '@/lib/session-cookie'
import { backendUrl, clientIpHeaders } from '@/lib/backend-server'
import { MAX_BODY_BYTES, readWriteBody } from '@/lib/write-guard'

// Vercel Hobby permite no máximo 60 s; o backend (Render free) pode dormir.
export const maxDuration = 60

const UPSTREAM_TIMEOUT_MS = 55000

type RouteParams = { params: Promise<{ path: string[] }> }

// Forwards browser requests to the backend, attaching the session token read
// from this app's own httpOnly cookie as a Bearer header. This keeps the real
// session cookie scoped to the frontend's domain so middleware can read it,
// while the backend never has to be on the same site as the frontend.
async function proxy(request: NextRequest, { params }: RouteParams) {
  const { path } = await params
  const targetPath = `/${path.join('/')}`
  const cookieStore = await cookies()
  const token = cookieStore.get(AUTH_TOKEN_COOKIE)?.value

  let body: string | undefined
  if (!['GET', 'HEAD'].includes(request.method)) {
    const write = await readWriteBody(request, MAX_BODY_BYTES)
    if (write.rejected) return write.rejected
    body = write.body
  }
  const headers: Record<string, string> = clientIpHeaders(request)
  const contentType = request.headers.get('content-type')

  if (body && contentType) {
    headers['Content-Type'] = contentType
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  let backendResponse: Response
  try {
    await applyDevLatency()
    backendResponse = await fetch(
      `${backendUrl()}${targetPath}${request.nextUrl.search}`,
      {
        method: request.method,
        headers,
        body,
        cache: 'no-store',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
      }
    )
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    return NextResponse.json(
      {
        message: timedOut
          ? 'O servidor demorou para responder. Tente de novo.'
          : 'Não foi possível falar com o servidor. Tente de novo.'
      },
      { status: timedOut ? 504 : 502 }
    )
  }

  if (backendResponse.status === 204 || backendResponse.status === 304) {
    const response = new NextResponse(null, { status: backendResponse.status })
    // Trocar a senha encerra as sessões: o token novo vem nesta resposta.
    if (targetPath === '/auth/change-password') {
      const renewed = backendSessionToken(backendResponse)
      if (renewed) setSessionCookie(response, renewed)
    }
    return response
  }

  const responseBody = await backendResponse.arrayBuffer()

  return new NextResponse(responseBody, {
    status: backendResponse.status,
    headers: {
      'content-type':
        backendResponse.headers.get('content-type') ?? 'application/json'
    }
  })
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
