import {
  AwsGeocodingAdapter,
  type PlaceSearchClient
} from '@/shared/infra/geocoding/aws-geocoding.adapter'
import { GeocodingUnavailable } from '@/shared/infra/geocoding/geocoding.port'

const casas = (n: number) => (String(n).split('.')[1] ?? '').length

const viaCepOk = {
  cep: '01310-100',
  logradouro: 'Avenida Paulista',
  bairro: 'Bela Vista',
  localidade: 'São Paulo',
  uf: 'SP'
}

function resposta(corpo: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => corpo } as unknown as Response
}

function locationCom(
  point: number[] | null
): PlaceSearchClient & { send: jest.Mock } {
  return {
    send: jest.fn(async () => ({
      Results: point ? [{ Place: { Geometry: { Point: point } } }] : []
    }))
  }
}

describe('AwsGeocodingAdapter', () => {
  it('só o CEP vai na URL e sem cabeçalhos de identificação', async () => {
    const fetchFn = jest.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        resposta(viaCepOk)
    )
    const adapter = new AwsGeocodingAdapter({
      fetchFn,
      placeSearch: locationCom([-46.6525, -23.5614]),
      placeIndexName: 'indice'
    })
    await adapter.geocodeCep('01310-100')
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://viacep.com.br/ws/01310100/json/')
    expect(init?.headers).toBeUndefined()
    expect(init?.signal).toBeDefined()
  })

  it('arredonda as coordenadas do Location (nada mais fino sai)', async () => {
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta(viaCepOk)),
      placeSearch: locationCom([-46.652512345, -23.561498765]),
      placeIndexName: 'indice'
    })
    const p = await adapter.geocodeCep('01310100')
    expect(p).toEqual({ lat: -23.56, lng: -46.65 })
    expect(casas(p?.lat as number)).toBeLessThanOrEqual(2)
    expect(casas(p?.lng as number)).toBeLessThanOrEqual(2)
  })

  it('envia bairro, cidade, UF e CEP ao índice, restrito ao Brasil', async () => {
    const loc = locationCom([-46.65, -23.56])
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta(viaCepOk)),
      placeSearch: loc,
      placeIndexName: 'meu-indice'
    })
    await adapter.geocodeCep('01310100')
    const comando = loc.send.mock.calls[0][0] as {
      input: Record<string, unknown>
    }
    expect(comando.input.IndexName).toBe('meu-indice')
    expect(comando.input.FilterCountries).toEqual(['BRA'])
    expect(comando.input.MaxResults).toBe(1)
    expect(String(comando.input.Text)).toContain('Bela Vista')
    expect(String(comando.input.Text)).toContain('São Paulo')
    expect(String(comando.input.Text)).toContain('01310-100')
    // o logradouro não é necessário: o CEP/bairro bastam para coordenada grosseira
    expect(String(comando.input.Text)).not.toContain('Paulista')
  })

  it('ViaCEP {erro:true} devolve null sem chamar o Location', async () => {
    const loc = locationCom([-46.65, -23.56])
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta({ erro: true })),
      placeSearch: loc,
      placeIndexName: 'indice'
    })
    await expect(adapter.geocodeCep('99999999')).resolves.toBeNull()
    expect(loc.send).not.toHaveBeenCalled()
  })

  it('CEP inválido devolve null sem chamar a rede', async () => {
    const fetchFn = jest.fn()
    const adapter = new AwsGeocodingAdapter({ fetchFn })
    await expect(adapter.geocodeCep('123')).resolves.toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('timeout do ViaCEP vira GeocodingUnavailable', async () => {
    const erro = Object.assign(new Error('aborted'), { name: 'TimeoutError' })
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => {
        throw erro
      })
    })
    await expect(adapter.geocodeCep('01310100')).rejects.toBeInstanceOf(
      GeocodingUnavailable
    )
  })

  it('HTTP 5xx e JSON quebrado viram GeocodingUnavailable', async () => {
    const a = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta({}, false, 503))
    })
    await expect(a.geocodeCep('01310100')).rejects.toBeInstanceOf(
      GeocodingUnavailable
    )
    const b = new AwsGeocodingAdapter({
      fetchFn: jest.fn(
        async () =>
          ({
            ok: true,
            status: 200,
            json: async () => {
              throw new SyntaxError('x')
            }
          }) as unknown as Response
      )
    })
    await expect(b.geocodeCep('01310100')).rejects.toBeInstanceOf(
      GeocodingUnavailable
    )
  })

  it('erro do Location vira GeocodingUnavailable', async () => {
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta(viaCepOk)),
      placeSearch: {
        send: jest.fn(async () => {
          throw new Error('AccessDenied')
        })
      },
      placeIndexName: 'indice'
    })
    await expect(adapter.geocodeCep('01310100')).rejects.toBeInstanceOf(
      GeocodingUnavailable
    )
  })

  it('Location sem resultado cai no centroide da UF (grosseiro)', async () => {
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta(viaCepOk)),
      placeSearch: locationCom(null),
      placeIndexName: 'indice'
    })
    const p = await adapter.geocodeCep('01310100')
    expect(p).toEqual({ lat: -23.55, lng: -46.63 })
  })

  it('sem índice configurado usa a tabela por UF (fallback documentado)', async () => {
    const loc = locationCom([0, 0])
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta({ ...viaCepOk, uf: 'PE' })),
      placeSearch: loc
    })
    const p = await adapter.geocodeCep('50010000')
    expect(p).toEqual({ lat: -8.05, lng: -34.88 })
    expect(loc.send).not.toHaveBeenCalled()
  })

  it('UF desconhecida sem índice devolve null', async () => {
    const adapter = new AwsGeocodingAdapter({
      fetchFn: jest.fn(async () => resposta({ ...viaCepOk, uf: 'XX' }))
    })
    await expect(adapter.geocodeCep('01310100')).resolves.toBeNull()
  })

  it('cache: o mesmo CEP não repete chamadas; "não achou" também é guardado', async () => {
    const fetchFn = jest.fn(async () => resposta(viaCepOk))
    const loc = locationCom([-46.65, -23.56])
    const adapter = new AwsGeocodingAdapter({
      fetchFn,
      placeSearch: loc,
      placeIndexName: 'indice'
    })
    await adapter.geocodeCep('01310100')
    await adapter.geocodeCep('01310-100')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(loc.send).toHaveBeenCalledTimes(1)

    const f2 = jest.fn(async () => resposta({ erro: true }))
    const a2 = new AwsGeocodingAdapter({ fetchFn: f2 })
    await a2.geocodeCep('99999999')
    await a2.geocodeCep('99999999')
    expect(f2).toHaveBeenCalledTimes(1)
  })

  it('cache: erros de serviço não são guardados', async () => {
    const fetchFn = jest
      .fn()
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(resposta(viaCepOk))
    const adapter = new AwsGeocodingAdapter({ fetchFn })
    await expect(adapter.geocodeCep('01310100')).rejects.toBeInstanceOf(
      GeocodingUnavailable
    )
    await expect(adapter.geocodeCep('01310100')).resolves.not.toBeNull()
  })
})
