import {
  FIXED_REGION_COUNT,
  FixedGeocodingAdapter
} from '@/shared/infra/geocoding/fixed-geocoding.adapter'
import { haversineKm } from '@/shared/infra/geocoding/geo'

const casas = (n: number) => (String(n).split('.')[1] ?? '').length
type Ponto = { lat: number; lng: number }

describe('FixedGeocodingAdapter', () => {
  const adapter = new FixedGeocodingAdapter()

  it('é determinístico: mesmo CEP, mesmo ponto (com ou sem hífen)', async () => {
    const a = await adapter.geocodeCep('01310-100')
    const b = await adapter.geocodeCep('01310100')
    expect(a).not.toBeNull()
    expect(a).toEqual(b)
  })

  it('CEPs diferentes da mesma faixa caem em pontos diferentes', async () => {
    const ceps = ['01310100', '01001000', '04538133', '05407002', '02012000']
    const pontos = await Promise.all(ceps.map((c) => adapter.geocodeCep(c)))
    const unicos = new Set(pontos.map((p) => `${p?.lat},${p?.lng}`))
    expect(unicos.size).toBeGreaterThanOrEqual(3)
  })

  it('espalha vários CEPs de uma faixa (poucas colisões)', async () => {
    const unicos = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const cep = `01${String(i * 4873)
        .padStart(6, '0')
        .slice(-6)}`
      const p = await adapter.geocodeCep(cep)
      unicos.add(`${p?.lat},${p?.lng}`)
    }
    expect(unicos.size).toBeGreaterThan(50)
  })

  it('o deslocamento fica a poucos km do centro da faixa', async () => {
    const sp = { lat: -23.55, lng: -46.63 }
    for (const cep of ['01310100', '03000000', '05999999', '04000123']) {
      const p = await adapter.geocodeCep(cep)
      expect(haversineKm(sp, p as Ponto)).toBeLessThan(15)
    }
  })

  it('capitais ficam perto do esperado', async () => {
    const casos: [string, Ponto][] = [
      ['20040020', { lat: -22.91, lng: -43.17 }], // RJ
      ['30140071', { lat: -19.92, lng: -43.94 }], // BH
      ['80010000', { lat: -25.43, lng: -49.27 }], // Curitiba
      ['90010000', { lat: -30.03, lng: -51.23 }], // Porto Alegre
      ['40020000', { lat: -12.97, lng: -38.5 }], // Salvador
      ['50010000', { lat: -8.05, lng: -34.88 }], // Recife
      ['60010000', { lat: -3.73, lng: -38.53 }], // Fortaleza
      ['70040010', { lat: -15.78, lng: -47.93 }], // Brasília
      ['74000000', { lat: -16.68, lng: -49.25 }], // Goiânia
      ['69010000', { lat: -3.12, lng: -60.02 }], // Manaus
      ['66010000', { lat: -1.46, lng: -48.5 }] // Belém
    ]
    for (const [cep, esperado] of casos) {
      const p = await adapter.geocodeCep(cep)
      expect(haversineKm(esperado, p as Ponto)).toBeLessThan(15)
    }
  })

  it('todas as faixas 01-99 têm coordenadas; 00 não existe e devolve null', async () => {
    for (let f = 1; f <= 99; f++) {
      const cep = `${String(f).padStart(2, '0')}500000`
      const p = await adapter.geocodeCep(cep)
      expect(p).not.toBeNull()
      expect(p?.lat).toBeGreaterThan(-34)
      expect(p?.lat).toBeLessThan(6)
      expect(p?.lng).toBeGreaterThan(-75)
      expect(p?.lng).toBeLessThan(-34)
    }
    expect(await adapter.geocodeCep('00500000')).toBeNull()
    expect(FIXED_REGION_COUNT).toBeGreaterThanOrEqual(99)
  })

  it('prefixo de 3 dígitos tem prioridade (Rio Branco)', async () => {
    const rb = await adapter.geocodeCep('69900000')
    const manaus = await adapter.geocodeCep('69010000')
    expect(rb).not.toEqual(manaus)
    expect(rb?.lng).toBeLessThan(-65)
  })

  it('CEP inválido devolve null e nunca lança', async () => {
    for (const cep of ['', '123', 'abc', '1234567890']) {
      await expect(adapter.geocodeCep(cep)).resolves.toBeNull()
    }
  })

  it('só devolve coordenadas grosseiras (2 casas)', async () => {
    for (let i = 0; i < 300; i++) {
      const cep = String(10000000 + i * 299999).slice(0, 8)
      const p = await adapter.geocodeCep(cep)
      if (p) {
        expect(casas(p.lat)).toBeLessThanOrEqual(2)
        expect(casas(p.lng)).toBeLessThanOrEqual(2)
      }
    }
  })
})
