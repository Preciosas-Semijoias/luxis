import { getActiveCampaign } from '@/api'
import type { PublicCampaignDto } from '@/api/model'

// Mesmo cache (ISR 60 s) e limite de espera das demais buscas do site: com o
// backend fora do ar a pagina renderiza como sem campanha.
const FETCH_OPTIONS = () =>
  ({
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(5000)
  }) as RequestInit

// Campanha ativa agora; `null` quando nao ha (corpo nulo) ou em qualquer falha.
export async function getActiveCampaignSafe(): Promise<PublicCampaignDto | null> {
  try {
    const res = await getActiveCampaign(FETCH_OPTIONS())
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
