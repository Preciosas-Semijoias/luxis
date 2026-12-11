import {
  boundingBox,
  haversineKm,
  roundCoarse
} from '@/shared/infra/geocoding/geo'

describe('roundCoarse', () => {
  it('arredonda a 2 casas decimais', () => {
    expect(roundCoarse(-23.550519)).toBe(-23.55)
    expect(roundCoarse(-46.633309)).toBe(-46.63)
    expect(roundCoarse(1.006)).toBe(1.01)
    expect(Object.is(roundCoarse(-0.004), 0)).toBe(true)
  })

  it('nunca devolve mais de 2 casas', () => {
    for (const v of [12.3456789, -0.0049, 179.999999, -33.3333333]) {
      const casas = (String(roundCoarse(v)).split('.')[1] ?? '').length
      expect(casas).toBeLessThanOrEqual(2)
    }
  })
})

describe('haversineKm', () => {
  const sp = { lat: -23.5505, lng: -46.6333 }
  const rj = { lat: -22.9068, lng: -43.1729 }

  it('SP-RJ fica em torno de 358 km', () => {
    expect(haversineKm(sp, rj)).toBeGreaterThan(355)
    expect(haversineKm(sp, rj)).toBeLessThan(362)
  })

  it('é simétrica e zero para o mesmo ponto', () => {
    expect(haversineKm(sp, sp)).toBe(0)
    expect(haversineKm(sp, rj)).toBeCloseTo(haversineKm(rj, sp), 9)
  })

  it('1 grau de latitude vale cerca de 111 km', () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(
      111.19,
      1
    )
  })
})

describe('boundingBox', () => {
  const centro = { lat: -23.55, lng: -46.63 }

  it('contém todos os pontos a até o raio (varredura em círculo)', () => {
    const raio = 50
    const box = boundingBox(centro.lat, centro.lng, raio)
    for (let grau = 0; grau < 360; grau += 5) {
      const rad = (grau * Math.PI) / 180
      const lat = centro.lat + ((raio * 0.999) / 111.19) * Math.cos(rad)
      const lng =
        centro.lng +
        ((raio * 0.999) / (111.19 * Math.cos((centro.lat * Math.PI) / 180))) *
          Math.sin(rad)
      expect(haversineKm(centro, { lat, lng })).toBeLessThanOrEqual(raio)
      expect(lat).toBeGreaterThanOrEqual(box.minLat)
      expect(lat).toBeLessThanOrEqual(box.maxLat)
      expect(lng).toBeGreaterThanOrEqual(box.minLng)
      expect(lng).toBeLessThanOrEqual(box.maxLng)
    }
  })

  it('é simétrica em torno do centro e cresce com o raio', () => {
    const a = boundingBox(centro.lat, centro.lng, 10)
    const b = boundingBox(centro.lat, centro.lng, 100)
    expect(centro.lat - a.minLat).toBeCloseTo(a.maxLat - centro.lat, 9)
    expect(b.maxLat - b.minLat).toBeGreaterThan(a.maxLat - a.minLat)
    expect(b.maxLng - b.minLng).toBeGreaterThan(a.maxLng - a.minLng)
  })

  it('limita latitude a [-90, 90]', () => {
    const box = boundingBox(89.9, 0, 500)
    expect(box.maxLat).toBeLessThanOrEqual(90)
  })
})
