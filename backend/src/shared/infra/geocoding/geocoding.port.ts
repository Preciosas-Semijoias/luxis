export const GEOCODING_PORT = 'GeocodingPort'

/**
 * Geocodificação por CEP. As coordenadas são GROSSEIRAS (2 casas decimais,
 * ≈ 1 km): nunca devolvem nem registram o endereço exato de ninguém.
 */
export interface GeocodingPort {
  /**
   * CEP inválido ou não encontrado devolve null (nunca lança por "não achou").
   * Falha de rede/serviço lança GeocodingUnavailable.
   */
  geocodeCep(cep: string): Promise<{ lat: number; lng: number } | null>
}

/** Serviço de geocodificação indisponível (rede, timeout, resposta inválida). */
export class GeocodingUnavailable extends Error {
  constructor(message = 'Serviço de geocodificação indisponível') {
    super(message)
    this.name = 'GeocodingUnavailable'
  }
}
