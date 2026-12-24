import { createServer } from 'node:http'
import { AddressInfo } from 'node:net'
import { Writable } from 'node:stream'
import pino from 'pino'
import pinoHttp from 'pino-http'
import { LOG_REDACT } from '@/shared/infra/logging/redact.config'

function capture() {
  const lines: string[] = []
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(chunk.toString())
      cb()
    }
  })
  return { lines, stream }
}

const SECRETS = {
  cpf: '123.456.789-09',
  email: 'maria@example.com',
  phone: '+5511999998888',
  password: 'SenhaSecreta123',
  newPassword: 'NovaSenhaSecreta123',
  code: '987654',
  token: 'tok-abc',
  accessToken: 'acc-abc',
  refreshToken: 'ref-abc',
  idToken: 'id-abc',
  authorization: 'Bearer jwt-abc',
  cookie: 'preciosas_session=jwt-abc',
  'set-cookie': 'preciosas_refresh=ref-abc'
}

describe('Pino: redação de dados pessoais e credenciais', () => {
  it('chaves no topo e aninhadas saem [Redacted]', () => {
    const { lines, stream } = capture()
    const log = pino({ redact: LOG_REDACT }, stream)
    log.info({
      ...SECRETS,
      body: { ...SECRETS },
      req: { body: { ...SECRETS } },
      dto: { cliente: { ...SECRETS } }
    })
    const out = lines.join('')
    for (const value of Object.values(SECRETS)) {
      expect(out).not.toContain(value)
    }
    expect(out).toContain('[Redacted]')
  })

  it('cabeçalhos de requisição e resposta saem [Redacted] pelo pino-http', async () => {
    const { lines, stream } = capture()
    const logger = pinoHttp({ redact: LOG_REDACT, level: 'info' }, stream)
    const server = createServer((req, res) => {
      logger(req, res)
      res.setHeader('set-cookie', 'preciosas_refresh=ref-abc; HttpOnly')
      res.end('ok')
    })
    await new Promise<void>((r) => server.listen(0, r))
    const { port } = server.address() as AddressInfo
    await fetch(`http://127.0.0.1:${port}/x`, {
      headers: {
        authorization: 'Bearer jwt-abc',
        cookie: 'preciosas_session=jwt-abc',
        'x-api-key': 'visivel'
      }
    })
    await new Promise<void>((r) => server.close(() => r()))
    const out = lines.join('')
    expect(out).toContain('"url":"/x"')
    expect(out).not.toContain('jwt-abc')
    expect(out).not.toContain('ref-abc')
    expect(out).toContain('[Redacted]')
  })

  it('segredo do proxy e IP do cliente não saem, nem no log feito durante a requisição', async () => {
    const { lines, stream } = capture()
    const logger = pinoHttp({ redact: LOG_REDACT, level: 'info' }, stream)
    const server = createServer((req, res) => {
      logger(req, res)
      req.log.info('dentro da requisição')
      res.end('ok')
    })
    await new Promise<void>((r) => server.listen(0, r))
    const { port } = server.address() as AddressInfo
    await fetch(`http://127.0.0.1:${port}/x`, {
      headers: {
        'x-preciosas-proxy-secret': 'segredo-sintetico-do-proxy',
        'x-preciosas-client-ip': '203.0.113.7'
      }
    })
    await new Promise<void>((r) => server.close(() => r()))
    const out = lines.join('')
    expect(out).toContain('dentro da requisição')
    expect(out).toContain('x-preciosas-proxy-secret')
    expect(out).not.toContain('segredo-sintetico-do-proxy')
    expect(out).not.toContain('203.0.113.7')
  })

  it('campos comuns (url, method, context) continuam visíveis', () => {
    const { lines, stream } = capture()
    const log = pino({ redact: LOG_REDACT }, stream)
    log.info({ context: 'Auth', method: 'POST' }, 'fluxo')
    expect(lines.join('')).toContain('"context":"Auth"')
  })
})
