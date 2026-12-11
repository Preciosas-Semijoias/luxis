import { DataSource } from 'typeorm'
import {
  buildCampaignSample,
  seedCampaign
} from '@/shared/infra/database/seeds/campaign.seed'

describe('campanha de exemplo do seed', () => {
  const now = new Date('2026-12-07T12:00:00Z')

  it('é agendada para depois do fim do ano seguinte, em modo TEXT e sem imagens', () => {
    const s = buildCampaignSample(now)
    expect(s.startsAt.getTime()).toBeGreaterThan(Date.UTC(2028, 0, 1))
    expect(s.endsAt.getTime()).toBeGreaterThan(s.startsAt.getTime())
    expect(s.headerMode).toBe('TEXT')
    expect(s.title).toBeTruthy()
    expect(s.palette).toBe('vinho')
  })

  it('sem administradora não grava nada', async () => {
    const query = jest.fn().mockResolvedValue([])
    const out = await seedCampaign({ query } as unknown as DataSource, now)
    expect(out.created).toBe(false)
    expect(out.skipped).toBeTruthy()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('não repete se o slug já existe', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'admin' }])
      .mockResolvedValueOnce([{ id: 'c1' }])
    const out = await seedCampaign({ query } as unknown as DataSource, now)
    expect(out.created).toBe(false)
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('grava uma campanha quando não há conflito', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'admin' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(undefined)
    const out = await seedCampaign({ query } as unknown as DataSource, now)
    expect(out.created).toBe(true)
    expect(query.mock.calls[3][0]).toMatch(/INSERT INTO campaigns/)
  })
})
