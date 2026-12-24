import 'reflect-metadata'
import { Writable } from 'node:stream'
import {
  Controller,
  Get,
  Logger,
  Module,
  NotFoundException,
  Param
} from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { NestFastifyApplication } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { Logger as PinoLogger, LoggerModule } from 'nestjs-pino'
import type { AppConfigService } from '@/shared/config/app-config.service'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { createFastifyAdapter } from '@/shared/infra/http/fastify-adapter'
import { LOG_REDACTION } from '@/shared/infra/logging/redact.config'

const CODE = 'abcdefgh2345'

@Controller('public/v1/reseller-catalogs/:code')
class FakeCatalogController {
  private readonly logger = new Logger('Fake')

  @Get()
  find(@Param('code') _code: string) {
    this.logger.log('dentro da requisição')
    return { resellerName: 'Ana' }
  }

  @Get('items')
  missing() {
    throw new NotFoundException('Catálogo indisponível')
  }

  @Get('categories')
  broken() {
    throw new Error(
      `falha em /public/v1/reseller-catalogs/${CODE}/categories no banco`
    )
  }
}

const lines: string[] = []
const stream = new Writable({
  write(chunk, _encoding, done) {
    lines.push(chunk.toString())
    done()
  }
})

@Module({
  imports: [
    // As mesmas opções de redação do AppModule. `forRoutes` explícito: o padrão
    // do nestjs-pino (`{/*splat}`) não casa neste Fastify e o teste não veria o
    // log de requisição.
    LoggerModule.forRoot({
      pinoHttp: [{ ...LOG_REDACTION }, stream],
      forRoutes: ['{*splat}']
    })
  ],
  controllers: [FakeCatalogController]
})
class LogModule {}

// A linha do fim da requisição sai no `finish` da resposta, que pode vir depois
// de o `inject` resolver.
async function requestLogged(): Promise<string> {
  const done = /"msg":"request (completed|errored)"/
  const deadline = Date.now() + 5000
  while (!done.test(lines.join(''))) {
    if (Date.now() > deadline) throw new Error('log de requisição não saiu')
    await new Promise((resolve) => setImmediate(resolve))
  }
  return lines.join('')
}

describe('código do link nos logs', () => {
  let app: NestFastifyApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [LogModule]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      createFastifyAdapter(),
      { bufferLogs: true }
    )
    app.useLogger(app.get(PinoLogger))
    app.useGlobalFilters(
      new GlobalExceptionFilter(
        { isProduction: () => true } as AppConfigService,
        app.get(HttpAdapterHost)
      )
    )
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })
  afterAll(async () => app?.close())

  it.each([
    ['200', '', 200],
    ['404', '/items', 404],
    ['subrota desconhecida', '/nao-existe', 404],
    ['500', '/categories', 500],
    ['com query', '?x=1', 200]
  ])('%s: nenhuma linha traz o código', async (_name, suffix, status) => {
    lines.length = 0
    const response = await app.inject({
      url: `/public/v1/reseller-catalogs/${CODE}${suffix}`
    })
    expect(response.statusCode).toBe(status)
    const out = await requestLogged()
    expect(out).toContain('reseller-catalogs/[Redacted]')
    expect(out).not.toContain(CODE)
  })

  it('caminho com maiúsculas (o roteador aceita ou não) também é redigido', async () => {
    lines.length = 0
    await app.inject({ url: `/Public/V1/Reseller-Catalogs/${CODE}` })
    expect(await requestLogged()).not.toContain(CODE)
  })
})
