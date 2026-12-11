import { Module, forwardRef } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AppModule } from '@/app.module'
import { GetSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/get-site-settings.use-case'
import { UpdateSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/update-site-settings.use-case'
import { PublicSiteSettingsController } from '@/modules/site-settings/presentation/public-site-settings.controller'
import { SiteSettingsController } from '@/modules/site-settings/presentation/site-settings.controller'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { SiteSettingsTypeOrmEntity } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.entity'
import { SiteSettingsTypeOrmRepository } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.repository'

@Module({
  imports: [
    TypeOrmModule.forFeature([SiteSettingsTypeOrmEntity]),
    forwardRef(() => AppModule)
  ],
  controllers: [SiteSettingsController, PublicSiteSettingsController],
  providers: [
    CustomLogger,
    AppConfigService,
    GetSiteSettingsUseCase,
    UpdateSiteSettingsUseCase,
    {
      provide: 'SiteSettingsRepository',
      useClass: SiteSettingsTypeOrmRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class SiteSettingsModule {}
