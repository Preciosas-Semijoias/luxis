import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { Writable } from 'node:stream'
import { HttpException, HttpStatus, Logger } from '@nestjs/common'
import pino from 'pino'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { LOG_REDACT } from '@/shared/infra/logging/redact.config'

describe('GlobalExceptionFilter', () => {
  const run = (
    exception: unknown,
    production: boolean,
    url = '/public/v1/me?cep=01001000&email=maria@example.com'
  ) => {
    const reply = jest.fn()
    const filter = new GlobalExceptionFilter(
      { isProduction: () => production } as never,
      { httpAdapter: { reply } } as never
    )
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ url }),
        getResponse: () => ({})
      })
    }
    filter.catch(exception, host as never)
    const [, body, status] = reply.mock.calls[0]
    return { body, status }
  }

  let errorSpy: jest.SpyInstance
  let warnSpy: jest.SpyInstance
  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation()
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation()
  })
  afterEach(() => jest.restoreAllMocks())

  it('produção: erro não-HTTP responde mensagem genérica e loga a real', () => {
    const { body, status } = run(
      new Error('relation "customers" column "cpf_hash" does not exist'),
      true
    )
    expect(status).toBe(500)
    expect(body.message).toBe('Internal server error')
    expect(body.error).toBe('Internal Server Error')
    expect(JSON.stringify(body)).not.toContain('cpf_hash')
    expect(body).not.toHaveProperty('stack')
    expect(errorSpy.mock.calls[0][0]).toContain('cpf_hash')
  })

  it('fora de produção a mensagem real continua saindo (diagnóstico)', () => {
    const { body } = run(new Error('falha de teste'), false)
    expect(body.message).toBe('falha de teste')
  })

  it('HttpException mantém a própria mensagem em produção', () => {
    const { body, status } = run(
      new HttpException('Não encontrado', HttpStatus.NOT_FOUND),
      true
    )
    expect(status).toBe(404)
    expect(body.message).toBe('Não encontrado')
    expect(warnSpy).toHaveBeenCalled()
  })

  it('resposta e log levam só o caminho, nunca a query string', () => {
    const { body } = run(new Error('x'), true)
    expect(body.path).toBe('/public/v1/me')
    const logged = errorSpy.mock.calls.map((c) => c[0]).join('\n')
    expect(logged).toContain('/public/v1/me')
    expect(logged).not.toContain('01001000')
    expect(logged).not.toContain('maria@example.com')
  })
})

describe('redact do Pino: dados pessoais da cliente/revendedora', () => {
  it('cep, nome, endereço, coordenadas e cpf saem [Redacted] (topo, corpo e aninhado)', () => {
    const lines: string[] = []
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString())
        cb()
      }
    })
    const log = pino({ redact: LOG_REDACT }, stream)
    const secrets = {
      cep: '01001000',
      name: 'Maria Fixture',
      surname: 'Sobrenome Fixture',
      address: 'Rua Segredo Fixture',
      residence: 'Casa Fixture',
      lat: -23.12345,
      lng: -46.54321,
      cpf: '52998224725',
      phone: '11999990000',
      email: 'maria@example.com',
      password: 'SenhaSecreta123',
      code: '987654'
    }
    log.info({
      ...secrets,
      req: { body: { ...secrets }, query: { ...secrets } },
      dto: { cliente: { ...secrets } }
    })
    const out = lines.join('')
    for (const value of Object.values(secrets)) {
      expect(out).not.toContain(String(value))
    }
    expect(out).toContain('[Redacted]')
  })
})

describe('rotas com :id exigem UUID', () => {
  const walk = (dir: string, acc: string[] = []): string[] => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full, acc)
      else if (name.endsWith('.controller.ts')) acc.push(full)
    }
    return acc
  }

  it('todo @Param de id usa ParseUUIDPipe (sem id cru no banco)', () => {
    const root = join(__dirname, '../../../src')
    const offenders: string[] = []
    for (const file of walk(root)) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(
        /@Param\('(id|resellerId|fromResellerId)'(?:,\s*([^)]*))?\)/g
      )) {
        if (!m[2]?.includes('ParseUUIDPipe')) {
          offenders.push(`${file.split('/src/')[1]}: ${m[0]}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
