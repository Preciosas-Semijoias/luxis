import type {
  OfferKind,
  OfferRef,
  Window
} from '@/modules/campaign/domain/campaign.types'

export type { OfferKind, OfferRef, Window }

export interface WindowPlan {
  /** Ofertas que passariam da nova janela: ganham o recorte (início e/ou fim). */
  shorten: OfferRef[]
  /** Ofertas que começavam/terminavam junto com a campanha e podem acompanhar a nova data. */
  extendable: OfferRef[]
  /** Ofertas inteiramente fora da nova janela: não dá para recortar, saem do vínculo. */
  outside: OfferRef[]
}

const ms = (d: Date) => d.getTime()

/** Recorte: dentro de `next`, nas duas pontas. */
export function applyShorten(o: OfferRef, next: Window): Window {
  return {
    startsAt: new Date(Math.max(ms(o.startsAt), ms(next.startsAt))),
    endsAt: new Date(Math.min(ms(o.endsAt), ms(next.endsAt)))
  }
}

/** Acompanha a nova data só na ponta que coincidia com a janela antiga. */
export function applyExtend(o: OfferRef, old: Window, next: Window): Window {
  return {
    startsAt:
      ms(o.startsAt) === ms(old.startsAt) &&
      ms(next.startsAt) < ms(old.startsAt)
        ? next.startsAt
        : o.startsAt,
    endsAt:
      ms(o.endsAt) === ms(old.endsAt) && ms(next.endsAt) > ms(old.endsAt)
        ? next.endsAt
        : o.endsAt
  }
}

/**
 * Calcula o que muda nas ofertas ligadas quando a janela da campanha muda.
 * Oferta encerrada à mão (`endedAt`) fica fora de tudo. Puro: a gravação é do repositório.
 */
export function planWindowChange(
  campaign: Window,
  offers: OfferRef[],
  next: Window
): WindowPlan {
  const plan: WindowPlan = { shorten: [], extendable: [], outside: [] }
  for (const o of offers) {
    if (o.endedAt !== null) continue
    const poke =
      ms(o.endsAt) > ms(next.endsAt) || ms(o.startsAt) < ms(next.startsAt)
    if (poke) {
      const clipped = applyShorten(o, next)
      if (ms(clipped.endsAt) <= ms(clipped.startsAt)) plan.outside.push(o)
      else plan.shorten.push(o)
      continue
    }
    const extEnd =
      ms(next.endsAt) > ms(campaign.endsAt) &&
      ms(o.endsAt) === ms(campaign.endsAt)
    const extStart =
      ms(next.startsAt) < ms(campaign.startsAt) &&
      ms(o.startsAt) === ms(campaign.startsAt)
    if (extEnd || extStart) plan.extendable.push(o)
  }
  return plan
}

/** Toda oferta ligada a uma campanha fica dentro da janela dela; `true` se esta passa. */
export function offerOutsideWindow(campaign: Window, offer: Window): boolean {
  return (
    ms(offer.startsAt) < ms(campaign.startsAt) ||
    ms(offer.endsAt) > ms(campaign.endsAt)
  )
}
