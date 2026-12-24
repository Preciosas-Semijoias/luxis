import { NextRequest, NextResponse } from 'next/server'
import { applyDevLatency } from '@/lib/dev-latency'
import { backendSessionToken, setSessionCookie } from '@/lib/session-cookie'
import { backendUrl, clientIpHeaders } from '@/lib/backend-server'
import { MAX_AUTH_BODY_BYTES, readWriteBody } from '@/lib/write-guard'

export const maxDuration = 60

// Calls the backend login server-to-server and re-issues the session token
// as a cookie scoped to this app's own domain. The browser only talks to the
// panel (app.<domain>), so a Set-Cookie from the backend would not reach it:
// the token is extracted and re-set explicitly here.
export async function POST(request: NextRequest) {
  const { body, rejected } = await readWriteBody(request, MAX_AUTH_BODY_BYTES)
  if (rejected) return rejected

  let backendResponse: Response
  try {
    await applyDevLatency()
    backendResponse = await fetch(`${backendUrl()}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...clientIpHeaders(request)
      },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(55000)
    })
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

  if (!backendResponse.ok) {
    const data = await backendResponse.json().catch(() => undefined)
    return NextResponse.json(data ?? { message: 'Falha na autenticação' }, {
      status: backendResponse.status
    })
  }

  const token = backendSessionToken(backendResponse)

  if (!token) {
    return NextResponse.json(
      { message: 'Sessão não pôde ser criada' },
      { status: 502 }
    )
  }

  const response = new NextResponse(null, { status: 204 })
  setSessionCookie(response, token)

  return response
}
