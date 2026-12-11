import { computeCampaignStatus } from '@/modules/campaign/domain/services/campaign-status'
import { CampaignStatus } from '@/modules/campaign/domain/campaign.types'

const T = (iso: string) => new Date(iso)
const c = {
  startsAt: T('2026-12-10T00:00:00Z'),
  endsAt: T('2026-12-20T00:00:00Z')
}

describe('computeCampaignStatus', () => {
  it('antes do início é agendada', () => {
    expect(computeCampaignStatus(c, T('2026-12-09T23:59:59Z'))).toBe(
      CampaignStatus.SCHEDULED
    )
  })

  it('início é inclusivo', () => {
    expect(computeCampaignStatus(c, c.startsAt)).toBe(CampaignStatus.ACTIVE)
  })

  it('dentro da janela é ativa', () => {
    expect(computeCampaignStatus(c, T('2026-12-15T12:00:00Z'))).toBe(
      CampaignStatus.ACTIVE
    )
  })

  it('fim é exclusivo', () => {
    expect(computeCampaignStatus(c, T('2026-12-19T23:59:59Z'))).toBe(
      CampaignStatus.ACTIVE
    )
    expect(computeCampaignStatus(c, c.endsAt)).toBe(CampaignStatus.ENDED)
  })

  it('depois do fim é encerrada', () => {
    expect(computeCampaignStatus(c, T('2027-01-01T00:00:00Z'))).toBe(
      CampaignStatus.ENDED
    )
  })
})
