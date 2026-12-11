import { boundingBox } from '@/shared/infra/geocoding/geo'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'

/**
 * Bloco geográfico COMPARTILHADO entre a atribuição (`findCandidates`), as
 * revendedoras próximas (`nearbyHolders`) e o estoque na região do catálogo: distância Haversine em SQL
 * (`LEAST(1, ...)` evita estouro por arredondamento) a partir de $1 (lat) e $2
 * (lng), e o filtro de revendedora ativa, com opt-in e coordenadas dentro da
 * caixa envolvente ($3 papel, $4 status, $5..$8 caixa). Os parâmetros $1..$8
 * vêm de `geoParams`; a consulta usa o alias `u` para `users`.
 */
export const HAVERSINE_KM_SQL = `2 * 6371 * asin(LEAST(1, sqrt(
                  power(sin(radians(u.lat::float8 - $1::float8) / 2), 2) +
                  cos(radians($1::float8)) * cos(radians(u.lat::float8)) *
                  power(sin(radians(u.lng::float8 - $2::float8) / 2), 2)
                )))`
export const RESELLER_IN_BOX_SQL = `u.role = $3 AND u.status = $4 AND u.orders_opt_in = true
           AND u.lat IS NOT NULL AND u.lng IS NOT NULL
           AND u.lat BETWEEN $5::float8 AND $6::float8
           AND u.lng BETWEEN $7::float8 AND $8::float8`

/** Os 8 primeiros parâmetros que `HAVERSINE_KM_SQL` e `RESELLER_IN_BOX_SQL` esperam. */
export const geoParams = (
  at: { lat: number; lng: number },
  radiusKm: number
): unknown[] => {
  const box = boundingBox(at.lat, at.lng, radiusKm)
  return [
    at.lat,
    at.lng,
    Role.RESELLER,
    UserStatus.ACTIVE,
    box.minLat,
    box.maxLat,
    box.minLng,
    box.maxLng
  ]
}
