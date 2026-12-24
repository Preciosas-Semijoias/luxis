import { NestFactory } from '@nestjs/core'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { Logger, ValidationPipe } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { Logger as PinoLogger } from 'nestjs-pino'
import { SwaggerModule } from '@nestjs/swagger'
import { swaggerConfig, swaggerOptions } from '@/shared/config/swagger.config'
import { NestFastifyApplication } from '@nestjs/platform-fastify'
import fastifyCookie from '@fastify/cookie'
import { registerAuditHook } from '@/shared/infra/audit/audit-request.hook'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'
import { createFastifyAdapter } from '@/shared/infra/http/fastify-adapter'

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    createFastifyAdapter(),
    { bufferLogs: true }
  )

  await app.register(fastifyCookie)
  registerAuditHook(
    app.getHttpAdapter().getInstance(),
    app.get(ClientIpService)
  )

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

  // No SIGTERM do deploy, o histórico grava o que ainda está agregado.
  app.enableShutdownHooks()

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
