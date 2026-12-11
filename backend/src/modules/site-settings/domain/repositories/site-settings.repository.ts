import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'

/** Campos editáveis das configurações (patch parcial). */
export type SiteSettingsPatch = Partial<Omit<SiteSettings, 'updatedAt'>>

export abstract class SiteSettingsRepository {
  /** Devolve a linha única (a migração a cria). */
  abstract get(): Promise<SiteSettings>
  abstract update(patch: SiteSettingsPatch): Promise<SiteSettings>
}
