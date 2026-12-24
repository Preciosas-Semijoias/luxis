// Só para as rotas de servidor do painel (app/api/**): confere quem pede uma
// escrita e lê o corpo com teto, antes de repassá-lo ao backend.
import { NextRequest, NextResponse } from 'next/server'

// Mesmo teto do backend e do Caddy (as fotos vão direto ao S3).
export const MAX_BODY_BYTES = 1024 * 1024
export const MAX_AUTH_BODY_BYTES = 16 * 1024

const refuse = (status: number, message: string) =>
  NextResponse.json({ message }, { status })

// Outro site (ou o site público, same-site) não escreve no painel. Sem
// Sec-Fetch-Site (fora de HTTPS), vale o Origin contra o Host, que o Caddy
// repassa; a URL interna do contêiner não serve para comparar.
export function rejectForeignOrigin(request: NextRequest): NextResponse | null {
  const site = request.headers.get('sec-fetch-site')
  const origin = request.headers.get('origin')
  const own = site
    ? site === 'same-origin' || site === 'none'
    : origin === null || hostOf(origin) === request.headers.get('host')
  return own ? null : refuse(403, 'Origem não permitida.')
}

function hostOf(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return undefined
  }
}

// Lê em pedaços: sem Content-Length (chunked), o teto ainda vale.
async function readText(request: NextRequest, maxBytes: number) {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks).toString('utf8')
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
}

export type WriteBody =
  | { body: string; rejected?: undefined }
  | { body?: undefined; rejected: NextResponse }

export async function readWriteBody(
  request: NextRequest,
  maxBytes: number
): Promise<WriteBody> {
  const rejected = rejectForeignOrigin(request)
  if (rejected) return { rejected }

  const body = await readText(request, maxBytes)
  if (body === null) {
    return { rejected: refuse(413, 'Requisição grande demais.') }
  }

  // Um <form> de outro site não consegue enviar application/json.
  const type = request.headers.get('content-type') ?? ''
  if (body && !/^application\/json\s*(;|$)/i.test(type)) {
    return { rejected: refuse(415, 'Envie o corpo em JSON.') }
  }
  return { body }
}
