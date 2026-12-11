import { SearchPlaceIndexForTextCommand } from '@aws-sdk/client-location'
import { TtlCache } from './cache'
import { formatCep, normalizeCep } from './cep'
import { type GeocodingPort, GeocodingUnavailable } from './geocoding.port'
import { roundCoarse } from './geo'
import { centerForUf } from './regions'

type Ponto = { lat: number; lng: number }

/** Parte do cliente do Amazon Location que o adaptador usa (facilita simular). */
export interface PlaceSearchClient {
  send(command: SearchPlaceIndexForTextCommand): Promise<{
    Results?: { Place?: { Geometry?: { Point?: number[] } } }[]
  }>
}

type ViaCepResposta = {
  erro?: boolean | string
  bairro?: string
  localidade?: string
  uf?: string
}

export type AwsGeocodingOptions = {
  fetchFn?: typeof fetch
  placeSearch?: PlaceSearchClient
  /** Nome do índice de lugares (LOCATION_PLACE_INDEX). Vazio = só tabela por UF. */
  placeIndexName?: string
  timeoutMs?: number
  cacheTtlMs?: number
  cacheMax?: number
}

const VIACEP_TIMEOUT_MS = 4000
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_MAX = 5000

/**
 * Adaptador de produção. 1) ViaCEP (só o CEP na URL, sem cabeçalhos próprios)
 * devolve bairro, cidade e UF; 2) Amazon Location (SearchPlaceIndexForText,
 * índice em LOCATION_PLACE_INDEX) devolve o ponto. Sem índice configurado, ou
 * sem resultado, cai no centroide da UF (capital): é um fallback grosseiro
 * (dezenas a centenas de km), aceitável só para não perder o pedido, e deve
 * ser trocado configurando o índice. Toda coordenada sai arredondada a 2 casas;
 * nada do endereço nem do CEP é registrado em log aqui.
 */
export class AwsGeocodingAdapter implements GeocodingPort {
  private readonly fetchFn: typeof fetch
  private readonly cache: TtlCache<Ponto | null>

  constructor(private readonly options: AwsGeocodingOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch
    this.cache = new TtlCache(
      options.cacheTtlMs ?? CACHE_TTL_MS,
      options.cacheMax ?? CACHE_MAX
    )
  }

  async geocodeCep(cep: string): Promise<Ponto | null> {
    const cep8 = normalizeCep(cep)
    if (!cep8) return null

    const cached = this.cache.get(cep8)
    if (cached) return cached.value

    const result = await this.resolve(cep8)
    // só guarda respostas definitivas (inclusive "não achou"); erros lançam antes
    this.cache.set(cep8, result)
    return result
  }

  private async resolve(cep8: string): Promise<Ponto | null> {
    const endereco = await this.consultarViaCep(cep8)
    if (!endereco) return null

    const { placeSearch, placeIndexName } = this.options
    if (placeSearch && placeIndexName) {
      const ponto = await this.consultarLocation(
        placeSearch,
        placeIndexName,
        cep8,
        endereco
      )
      if (ponto) return ponto
    }
    return this.centroideDaUf(endereco.uf)
  }

  private async consultarViaCep(cep8: string): Promise<ViaCepResposta | null> {
    let corpo: ViaCepResposta
    try {
      const res = await this.fetchFn(`https://viacep.com.br/ws/${cep8}/json/`, {
        signal: AbortSignal.timeout(this.options.timeoutMs ?? VIACEP_TIMEOUT_MS)
      })
      if (!res.ok) {
        throw new GeocodingUnavailable(`ViaCEP respondeu HTTP ${res.status}`)
      }
      corpo = (await res.json()) as ViaCepResposta
    } catch (error) {
      if (error instanceof GeocodingUnavailable) throw error
      // a mensagem do erro pode citar a URL (com o CEP): só o nome do erro segue
      const nome = error instanceof Error ? error.name : 'erro desconhecido'
      throw new GeocodingUnavailable(`Falha ao consultar o ViaCEP (${nome})`)
    }
    if (!corpo || typeof corpo !== 'object') {
      throw new GeocodingUnavailable('Resposta inválida do ViaCEP')
    }
    if (corpo.erro === true || corpo.erro === 'true') return null
    return corpo
  }

  private async consultarLocation(
    client: PlaceSearchClient,
    indexName: string,
    cep8: string,
    endereco: ViaCepResposta
  ): Promise<Ponto | null> {
    // sem logradouro: CEP, bairro, cidade e UF bastam para coordenada grosseira
    const texto = [
      formatCep(cep8),
      endereco.bairro,
      endereco.localidade,
      endereco.uf,
      'Brasil'
    ]
      .filter(Boolean)
      .join(', ')
    try {
      const res = await client.send(
        new SearchPlaceIndexForTextCommand({
          IndexName: indexName,
          Text: texto,
          FilterCountries: ['BRA'],
          MaxResults: 1
        })
      )
      const point = res.Results?.[0]?.Place?.Geometry?.Point
      // o Location devolve [longitude, latitude]
      if (
        !point ||
        point.length < 2 ||
        !Number.isFinite(point[0]) ||
        !Number.isFinite(point[1])
      ) {
        return null
      }
      return { lat: roundCoarse(point[1]), lng: roundCoarse(point[0]) }
    } catch (error) {
      const nome = error instanceof Error ? error.name : 'erro desconhecido'
      throw new GeocodingUnavailable(
        `Falha ao consultar o Amazon Location (${nome})`
      )
    }
  }

  private centroideDaUf(uf: string | undefined): Ponto | null {
    const centro = centerForUf(uf)
    return centro
      ? { lat: roundCoarse(centro.lat), lng: roundCoarse(centro.lng) }
      : null
  }
}
