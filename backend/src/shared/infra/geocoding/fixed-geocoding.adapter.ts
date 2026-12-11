import { normalizeCep } from './cep'
import type { GeocodingPort } from './geocoding.port'
import { roundCoarse } from './geo'
import { regionCenterForCep } from './regions'

export { FIXED_REGION_COUNT } from './regions'

/** Deslocamento máximo (graus) em cada eixo: ≈ 5,5 km. */
const MAX_OFFSET_DEG = 0.05

/** FNV-1a de 32 bits sobre os dígitos do CEP. */
function hashCep(cep8: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < cep8.length; i++) {
    h ^= cep8.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  // mistura final para espalhar bem os bits baixos e altos
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d) >>> 0
  h ^= h >>> 12
  return h >>> 0
}

/**
 * Adaptador determinístico para dev/teste: centro da região pelo prefixo do CEP
 * (3 dígitos, depois 2) mais um deslocamento fixo derivado do CEP, para que
 * CEPs distintos da mesma faixa não colidam. Sem rede. Resultado grosseiro.
 */
export class FixedGeocodingAdapter implements GeocodingPort {
  async geocodeCep(cep: string): Promise<{ lat: number; lng: number } | null> {
    const cep8 = normalizeCep(cep)
    if (!cep8) return null
    const center = regionCenterForCep(cep8)
    if (!center) return null

    const h = hashCep(cep8)
    const unit = (n: number) => (n % 1001) / 1000 - 0.5 // [-0.5, 0.5]
    const dLat = unit(h) * 2 * MAX_OFFSET_DEG
    const dLng = unit(Math.floor(h / 1001)) * 2 * MAX_OFFSET_DEG
    return {
      lat: roundCoarse(center.lat + dLat),
      lng: roundCoarse(center.lng + dLng)
    }
  }
}
