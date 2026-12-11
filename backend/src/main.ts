import { NestFactory } from '@nestjs/core'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { Logger, ValidationPipe } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { Logger as PinoLogger } from 'nestjs-pino'
import { SwaggerModule } from '@nestjs/swagger'
import { swaggerConfig, swaggerOptions } from '@/shared/config/swagger.config'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import fastifyCookie from '@fastify/cookie'
import { resolveTrustProxyHops } from '@/shared/infra/http/client-ip'

async function bootstrap() {
  // Saltos de proxy confiáveis (número, nunca `true`: quem chama o ALB direto
  // forja o X-Forwarded-For). Ver TRUST_PROXY_HOPS em docs/OPERATIONS.md.
  const trustProxyHops = resolveTrustProxyHops(process.env)
  const fastifyAdapter = new FastifyAdapter({
    // O Fastify aceita número (n-ésimo salto), mas o tipo do Nest não o declara.
    trustProxy: (trustProxyHops > 0 ? trustProxyHops : false) as boolean
  })
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    fastifyAdapter,
    { bufferLogs: true }
  )

  await app.register(fastifyCookie)

  const config = app.get(AppConfigService)
  const corsOrigins = config.getCorsOrigins()
  // Register the global exception filter using DI to provide HttpAdapterHost
  app.useGlobalFilters(app.get(GlobalExceptionFilter))

  app.useLogger(app.get(PinoLogger))
  const port = config.getPort() ?? 3000

  app.enableCors({
    origin:
      corsOrigins.length === 1 && corsOrigins[0] === '*' ? true : corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Preciosas-Client']
  })

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )

  // Swagger só fora de produção: evita custo no cold start do Render e não expõe a API
  if (!config.isProduction()) {
    const document = SwaggerModule.createDocument(
      app,
      swaggerConfig,
      swaggerOptions
    )
    SwaggerModule.setup('api/docs', app, document)
  }

  await app.listen(port, '0.0.0.0')
  Logger.log(`App running on http://localhost:${port}`, 'Bootstrap')
  if (!config.isProduction()) {
    Logger.log(
      `Swagger docs available at http://localhost:${port}/api/docs`,
      'Bootstrap'
    )
  }
  Logger.log(
    `Healthcheck available at http://localhost:${port}/health`,
    'Bootstrap'
  )
}

bootstrap()
