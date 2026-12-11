import {
  applyExtend,
  applyShorten,
  planWindowChange,
  type OfferRef
} from '@/modules/campaign/application/services/campaign-window'

const T = (d: number) => new Date(Date.UTC(2026, 11, d))
const W = (s: number, e: number) => ({ startsAt: T(s), endsAt: T(e) })
const offer = (
  id: string,
  s: number,
  e: number,
  endedAt: Date | null = null,
  kind: OfferRef['kind'] = 'promotion'
): OfferRef => ({
  kind,
  id: id as never,
  name: id,
  startsAt: T(s),
  endsAt: T(e),
  endedAt
})
const ids = (l: OfferRef[]) => l.map((o) => o.id).sort()

describe('planWindowChange', () => {
  const campaign = W(10, 20)

  it('encurtar pega só as ofertas que passariam do novo fim', () => {
    const offers = [
      offer('dentro', 10, 14),
      offer('passa', 12, 20),
      offer('igual', 10, 16)
    ]
    const plan = planWindowChange(campaign, offers, W(10, 16))
    expect(ids(plan.shorten)).toEqual(['passa'])
    expect(plan.extendable).toEqual([])
    expect(plan.outside).toEqual([])
  })

  it('espelha o início: oferta que começava antes do novo início entra em shorten', () => {
    const plan = planWindowChange(
      campaign,
      [offer('a', 10, 18), offer('b', 14, 18)],
      W(12, 20)
    )
    expect(ids(plan.shorten)).toEqual(['a'])
  })

  it('oferta encerrada à mão (endedAt) fica fora de tudo', () => {
    const plan = planWindowChange(
      campaign,
      [offer('manual', 12, 20, T(13)), offer('manualFim', 10, 20, T(11))],
      W(10, 16)
    )
    expect(plan.shorten).toEqual([])
    expect(plan.outside).toEqual([])
    const ext = planWindowChange(
      campaign,
      [offer('manual', 12, 20, T(13))],
      W(10, 25)
    )
    expect(ext.extendable).toEqual([])
  })

  it('estender lista as que acabavam junto com a campanha', () => {
    const offers = [
      offer('junto', 12, 20),
      offer('antes', 12, 18),
      offer('regra', 10, 20, null, 'cart-rule')
    ]
    const plan = planWindowChange(campaign, offers, W(10, 25))
    expect(ids(plan.extendable)).toEqual(['junto', 'regra'])
    expect(plan.shorten).toEqual([])
  })

  it('estender o início lista as que começavam junto', () => {
    const plan = planWindowChange(
      campaign,
      [offer('junto', 10, 15), offer('depois', 12, 15)],
      W(8, 20)
    )
    expect(ids(plan.extendable)).toEqual(['junto'])
  })

  it('oferta inteiramente fora da nova janela vai para outside (não dá para recortar)', () => {
    const plan = planWindowChange(
      campaign,
      [offer('tarde', 18, 20), offer('cedo', 10, 11)],
      W(12, 16)
    )
    expect(ids(plan.outside)).toEqual(['cedo', 'tarde'])
    expect(plan.shorten).toEqual([])
  })

  it('janela igual não muda nada', () => {
    const plan = planWindowChange(campaign, [offer('a', 10, 20)], W(10, 20))
    expect(plan).toEqual({ shorten: [], extendable: [], outside: [] })
  })
})

describe('applyShorten / applyExtend', () => {
  it('shorten recorta nas duas pontas', () => {
    expect(applyShorten(offer('a', 10, 20), W(12, 16))).toEqual(W(12, 16))
    expect(applyShorten(offer('a', 13, 15), W(12, 16))).toEqual(W(13, 15))
  })
  it('extend leva a ponta que coincidia com a antiga janela', () => {
    expect(applyExtend(offer('a', 12, 20), W(10, 20), W(10, 25))).toEqual(
      W(12, 25)
    )
    expect(applyExtend(offer('a', 10, 15), W(10, 20), W(8, 25))).toEqual(
      W(8, 15)
    )
    expect(applyExtend(offer('a', 10, 20), W(10, 20), W(8, 25))).toEqual(
      W(8, 25)
    )
  })
})
