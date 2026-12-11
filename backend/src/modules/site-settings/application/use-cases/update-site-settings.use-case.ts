import { Inject, Injectable } from '@nestjs/common'
import { UpdateSiteSettingsDto } from '@/modules/site-settings/application/dtos/update-site-settings.dto'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import {
  SiteSettingsPatch,
  SiteSettingsRepository
} from '@/modules/site-settings/domain/repositories/site-settings.repository'

@Injectable()
export class UpdateSiteSettingsUseCase {
  constructor(
    @Inject('SiteSettingsRepository')
    private readonly repository: SiteSettingsRepository
  ) {}

  async execute(input: UpdateSiteSettingsDto): Promise<SiteSettings> {
    // Só entra no patch o que veio definido: PATCH parcial não zera campos.
    const patch = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined)
    ) as SiteSettingsPatch
    return this.repository.update(patch)
  }
}
