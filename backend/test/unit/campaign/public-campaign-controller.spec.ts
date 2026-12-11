import 'reflect-metadata'
import { PublicCampaignController } from '@/modules/campaign/presentation/public-campaign.controller'
import { IS_PUBLIC_KEY } from '@/shared/infra/auth/decorators/public.decorator'

describe('PublicCampaignController (metadados)', () => {
  it('é público, sob /public/v1/campaign, com tag public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicCampaignController)).toBe(
      true
    )
    expect(Reflect.getMetadata('path', PublicCampaignController)).toBe(
      'public/v1/campaign'
    )
    expect(
      Reflect.getMetadata('swagger/apiUseTags', PublicCampaignController)
    ).toEqual(['public'])
  })

  it('a rota active tem Cache-Control curto (campanha entra/sai em até ~1 min no site)', () => {
    const h = Reflect.getMetadata(
      '__headers__',
      PublicCampaignController.prototype.active
    )
    expect(h).toContainEqual({
      name: 'Cache-Control',
      value: 'public, max-age=15, stale-while-revalidate=30'
    })
  })

  it('o controller não usa autenticação de admin (sem PoliciesGuard)', () => {
    const guards =
      Reflect.getMetadata('__guards__', PublicCampaignController) ?? []
    expect(guards.map((g: { name: string }) => g.name)).not.toContain(
      'PoliciesGuard'
    )
  })
})
