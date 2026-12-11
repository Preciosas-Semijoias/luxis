import { describe, expect, it } from 'vitest'
import { catalogHealth } from './catalog-health'

const model = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    name: { value: `Modelo ${id}` },
    publishedAt: '2026-01-01T00:00:00.000Z',
    images: [{ url: 'https://x/a.jpg', position: 0 }],
    ...extra
  }) as never

describe('catalogHealth (R6)', () => {
  it('ignora modelo não publicado', () => {
    const r = catalogHealth([model('a', { publishedAt: null, images: [] })], [])
    expect(r.issues).toEqual([])
    expect(r.publishedCount).toBe(0)
  })

  it('aponta publicado sem foto', () => {
    const r = catalogHealth([model('a', { images: [] })], [
      { modelId: 'a', status: 'IN_STOCK', count: 2 }
    ] as never)
    expect(r.issues).toEqual([
      expect.objectContaining({ modelId: 'a', noPhoto: true, noStock: false })
    ])
  })

  it('aponta publicado sem unidade disponível (só vendida não conta)', () => {
    const r = catalogHealth([model('a')], [
      { modelId: 'a', status: 'SOLD', count: 5 }
    ] as never)
    expect(r.issues[0]).toMatchObject({ noPhoto: false, noStock: true })
  })

  it('IN_STOCK ou ASSIGNED contam como disponível', () => {
    const rows = [
      { modelId: 'a', status: 'IN_STOCK', count: 1 },
      { modelId: 'b', status: 'ASSIGNED', count: 1 }
    ] as never
    const r = catalogHealth([model('a'), model('b')], rows)
    expect(r.issues).toEqual([])
    expect(r.publishedCount).toBe(2)
  })

  it('acumula os dois problemas', () => {
    const r = catalogHealth([model('a', { images: [] })], [])
    expect(r.issues[0]).toMatchObject({ noPhoto: true, noStock: true })
  })
})
