import { DocumentBuilder } from '@nestjs/swagger'

export const swaggerConfig = new DocumentBuilder()
  .setTitle('Preciosas Semijoias API')
  .setDescription('System API for Preciosas Semijoias')
  .setVersion('1.0')
  .addBearerAuth()
  .build()

export const swaggerOptions = {
  extraModels: [],
  deepScanRoutes: true,
  ignoreGlobalPrefix: true,
  operationIdFactory: (controllerKey: string, methodKey: string) => {
    const prefix = controllerKey.replace(/Controller$/, '')
    return `${prefix}_${methodKey}`
  }
}
