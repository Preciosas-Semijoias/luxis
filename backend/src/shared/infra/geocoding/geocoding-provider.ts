export type GeocodingProviderName = 'fixed' | 'aws'

/**
 * Escolha do adaptador. `GEOCODING_PROVIDER` explícito vale sempre; sem ele,
 * development/test/spec usam `fixed` (determinístico, sem rede) e production
 * usa `aws` (que, sem índice do Location, cai na tabela por UF: ver o adaptador).
 */
export function resolveGeocodingProvider(
  explicit: GeocodingProviderName | undefined,
  nodeEnv: 'development' | 'test' | 'production' | 'spec'
): GeocodingProviderName {
  // Coordenadas fixas só em dev/teste: em produção seria CEP -> ponto falso.
  if (explicit === 'fixed' && nodeEnv === 'production') {
    throw new Error('GEOCODING_PROVIDER=fixed não é permitido em produção')
  }
  if (explicit) return explicit
  return nodeEnv === 'production' ? 'aws' : 'fixed'
}
