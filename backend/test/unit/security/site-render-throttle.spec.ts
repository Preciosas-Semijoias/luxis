import { Controller, Get, Module, Post } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import {
  CLIENT_IP_HEADER,
  PROXY_SECRET_HEADER
} from '@/shared/infra/http/client-ip'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'
import { ClientIpThrottlerGuard } from '@/shared/infra/http/client-ip-throttler.guard'

const SECRET = 'segredo-sintetico-do-proxy'
const LIMIT = 2

@Controller('catalogo')
class CatalogController {
  @Get()
  list() {
    return []
  }

  @Post()
  write() {
    return []
  }
}

@Module({ controllers: [CatalogController] })
class TestModule {}

describe('limite de taxa das buscas do servidor do site', () => {
  let app: NestFastifyApplication

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        TestModule,
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: LIMIT }])
      ],
      providers: [
        { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
        {
          provide: ClientIpService,
          useValue: new ClientIpService({
            getSiteProxySecret: () => SECRET
          } as never)
        }
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter()
    )
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })

  afterEach(() => app.close())

  const statuses = async (
    times: number,
    headers: Record<string, string> = {},
    method: 'GET' | 'POST' = 'GET'
  ) => {
    const codes: number[] = []
    for (let i = 0; i < times; i++) {
      const res = await app.inject({ method, url: '/catalogo', headers })
      codes.push(res.statusCode)
    }
    return codes
  }

  it('com o segredo e sem IP de cliente, o teto é 20 vezes o da rota', async () => {
    const codes = await statuses(LIMIT * 20 + 1, {
      [PROXY_SECRET_HEADER]: SECRET
    })
    expect(codes.slice(0, -1).every((c) => c === 200)).toBe(true)
    expect(codes.at(-1)).toBe(429)
  })

  it.each([
    ['sem segredo', {}],
    ['com segredo errado', { [PROXY_SECRET_HEADER]: 'forjado' }],
    [
      'repassando um visitante',
      { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: '203.0.113.7' }
    ],
    [
      'com IP malformado',
      { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: 'lixo' }
    ]
  ])('%s vale o limite da rota', async (_caso, headers) => {
    expect((await statuses(LIMIT + 1, headers)).at(-1)).toBe(429)
  })

  it('o teto maior não vale para escrita', async () => {
    const codes = await statuses(
      LIMIT + 1,
      { [PROXY_SECRET_HEADER]: SECRET },
      'POST'
    )
    expect(codes.at(-1)).toBe(429)
  })
})
