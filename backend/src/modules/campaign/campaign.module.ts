import { forwardRef, Module } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { ArchiveCampaignUseCase } from '@/modules/campaign/application/use-cases/archive-campaign.use-case'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { DuplicateCampaignUseCase } from '@/modules/campaign/application/use-cases/duplicate-campaign.use-case'
import { GetActiveCampaignUseCase } from '@/modules/campaign/application/use-cases/get-active-campaign.use-case'
import { GetCampaignPageUseCase } from '@/modules/campaign/application/use-cases/get-campaign-page.use-case'
import { GetCampaignUseCase } from '@/modules/campaign/application/use-cases/get-campaign.use-case'
import { ListCampaignPalettesUseCase } from '@/modules/campaign/application/use-cases/list-campaign-palettes.use-case'
import { PreviewCampaignWindowUseCase } from '@/modules/campaign/application/use-cases/preview-campaign-window.use-case'
import { UpdateCampaignUseCase } from '@/modules/campaign/application/use-cases/update-campaign.use-case'
import { CAMPAIGN_REPOSITORY } from '@/modules/campaign/domain/repositories/campaign.repository'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { PublicCampaignController } from '@/modules/campaign/presentation/public-campaign.controller'
import { CampaignController } from '@/modules/campaign/presentation/campaign.controller'
import { MediaModule } from '@/shared/infra/media/media.module'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'

/** Campanhas sazonais: API da administração e a campanha ativa pública. */
@Module({
  imports: [forwardRef(() => AppModule), MediaModule],
  controllers: [CampaignController, PublicCampaignController],
  providers: [
    CreateCampaignUseCase,
    UpdateCampaignUseCase,
    ArchiveCampaignUseCase,
    DuplicateCampaignUseCase,
    GetCampaignPageUseCase,
    GetCampaignUseCase,
    ListCampaignPalettesUseCase,
    PreviewCampaignWindowUseCase,
    GetActiveCampaignUseCase,
    { provide: CAMPAIGN_REPOSITORY, useClass: CampaignTypeOrmRepository },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ],
  exports: [CAMPAIGN_REPOSITORY]
})
export class CampaignModule {}
