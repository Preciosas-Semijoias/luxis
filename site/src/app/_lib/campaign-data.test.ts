import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getActiveCampaign: vi.fn() }))
vi.mock('@/api', () => api)

import { getActiveCampaignSafe } from './campaign-data'

const campaign = { slug: 'natal', name: 'Natal', theme: {} }

beforeEach(() => vi.resetAllMocks())

describe('getActiveCampaignSafe', () => {
  it('devolve a campanha ativa', async () => {
    api.getActiveCampaign.mockResolvedValue({ status: 200, data: campaign })
    expect(await getActiveCampaignSafe()).toEqual(campaign)
    const opts = api.getActiveCampaign.mock.calls[0][0]
    expect(opts.next).toEqual({ revalidate: 60 })
    expect(opts.signal).toBeDefined()
  })

  it('corpo nulo/vazio (sem campanha) vira null', async () => {
    api.getActiveCampaign.mockResolvedValue({ status: 200, data: null })
    expect(await getActiveCampaignSafe()).toBeNull()
    api.getActiveCampaign.mockResolvedValue({ status: 200, data: '' })
    expect(await getActiveCampaignSafe()).toBeNull()
  })

  it('status de erro ou exceção (backend fora) vira null', async () => {
    api.getActiveCampaign.mockResolvedValue({ status: 500, data: {} })
    expect(await getActiveCampaignSafe()).toBeNull()
    api.getActiveCampaign.mockRejectedValue(new Error('fora'))
    expect(await getActiveCampaignSafe()).toBeNull()
  })
})
