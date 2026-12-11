import { Inject, Injectable } from '@nestjs/common'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { SiteSettingsRepository } from '@/modules/site-settings/domain/repositories/site-settings.repository'

@Injectable()
export class GetSiteSettingsUseCase {
  constructor(
    @Inject('SiteSettingsRepository')
    private readonly repository: SiteSettingsRepository
  ) {}

  async execute(): Promise<SiteSettings> {
    return this.repository.get()
  }
}
