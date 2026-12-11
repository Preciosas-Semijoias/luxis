import { Inject, Injectable } from '@nestjs/common'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  GEOCODING_PORT,
  type GeocodingPort
} from '@/shared/infra/geocoding/geocoding.port'

export interface ResolvedLocation {
  lat: number | null
  lng: number | null
}

const round5 = (value: number) => Math.round(value * 1e5) / 1e5

/**
 * Deriva as coordenadas (grosseiras) da revendedora a partir do CEP da
 * residência. A falha da geocodificação NUNCA bloqueia o cadastro: devolve
 * coordenadas nulas e registra um aviso sem o CEP (dado pessoal).
 */
@Injectable()
export class UserLocationService {
  constructor(
    @Inject(GEOCODING_PORT) private readonly geocoding: GeocodingPort,
    private readonly logger: CustomLogger
  ) {}

  async resolve(postalCode: PostalCode): Promise<ResolvedLocation> {
    try {
      const point = await this.geocoding.geocodeCep(postalCode.getValue())
      if (!point) return { lat: null, lng: null }
      return { lat: round5(point.lat), lng: round5(point.lng) }
    } catch {
      this.logger.warn(
        'Geocodificação da residência falhou; coordenadas ficam vazias',
        'UserLocationService'
      )
      return { lat: null, lng: null }
    }
  }
}
