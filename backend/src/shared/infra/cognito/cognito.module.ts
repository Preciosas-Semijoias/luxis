import { Module } from '@nestjs/common'
import { AppConfigService } from '@/shared/config/app-config.service'
import { ConfigModule } from '@/shared/config/config.module'
import { createCognitoPort } from '@/shared/infra/cognito/cognito.factory'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: COGNITO_PORT,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) =>
        createCognitoPort({
          provider: config.getCognitoProvider(),
          userPoolId: config.getCognitoUserPoolId(),
          issuer: config.getCognitoIssuer(),
          clientId: config.getCognitoBackendClientId(),
          clientSecret: config.getCognitoBackendClientSecret(),
          endpoint: config.getCognitoEndpoint(),
          region: config.getAwsRegion(),
          isProduction: config.isProduction()
        })
    }
  ],
  exports: [COGNITO_PORT]
})
export class CognitoModule {}
