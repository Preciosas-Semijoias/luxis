export type LatLng = { lat: number; lng: number }

export type BoundingBox = {
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
}

const EARTH_RADIUS_KM = 6371
/** Quilômetros por grau de latitude (esfera de 6371 km). */
const KM_PER_DEGREE = (Math.PI * EARTH_RADIUS_KM) / 180

/**
 * Arredonda uma coordenada a 2 casas decimais (≈ 1 km). Toda coordenada que sai
 * de um adaptador de geocodificação passa por aqui: nada mais fino é devolvido.
 */
export function roundCoarse(value: number): number {
  const rounded = Math.round(value * 100) / 100
  // evita "-0"
  return rounded === 0 ? 0 : rounded
}

const toRad = (deg: number) => (deg * Math.PI) / 180

/** Distância em km pelo círculo máximo (fórmula de Haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Caixa envolvente (pré-filtro do Haversine em SQL) que contém todos os pontos a
 * até `radiusKm` do centro. A largura em longitude usa o cosseno da latitude mais
 * extrema da caixa, então nunca fica menor que o necessário. Perto dos polos a
 * longitude vira a faixa inteira.
 */
export function boundingBox(
  lat: number,
  lng: number,
  radiusKm: number
): BoundingBox {
  const dLat = radiusKm / KM_PER_DEGREE
  const minLat = Math.max(-90, lat - dLat)
  const maxLat = Math.min(90, lat + dLat)
  const extremeLat = Math.max(Math.abs(minLat), Math.abs(maxLat))
  const cos = Math.cos(toRad(extremeLat))
  const dLng =
    cos < 1e-6 ? 180 : Math.min(180, radiusKm / (KM_PER_DEGREE * cos))
  return {
    minLat,
    maxLat,
    minLng: lng - dLng,
    maxLng: lng + dLng
  }
}
