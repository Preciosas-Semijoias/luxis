import { getActiveCampaign } from '@/api'
import type { PublicCampaignDto } from '@/api/model'
import { serverFetchOptions } from './server-fetch'

// Campanha ativa agora; `null` quando nao ha (corpo nulo) ou em qualquer falha.
export async function getActiveCampaignSafe(): Promise<PublicCampaignDto | null> {
  try {
    const res = await getActiveCampaign(serverFetchOptions())
    if (res.status !== 200) return null
    const data = res.data as PublicCampaignDto | null | ''
    if (!data || typeof data !== 'object' || typeof data.slug !== 'string') {
      return null
    }
    return data
  } catch {
    return null
  }
}
