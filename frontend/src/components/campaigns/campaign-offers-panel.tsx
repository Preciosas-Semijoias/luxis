'use client'

import { useState } from 'react'
import { Link2Off } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { formControlClass } from '@/components/form'
import { Button } from '@/components/ui/button'
import { campaignErrorMessage, useCampaignActions } from '@/hooks/use-campaigns'
import { useCartRuleActions, useCartRulesPage } from '@/hooks/use-cart-rules'
import { usePromotionActions, usePromotionsPage } from '@/hooks/use-promotions'
import { useFormatters } from '@/lib/use-formatters'

type Kind = 'promotion' | 'cart-rule'
type Offer = {
  kind: Kind
  id: string
  name: string
  status: string
  startsAt: string
  endsAt: string
  campaignId: string | null
}

const LIMIT = 100
const LINKABLE = ['SCHEDULED', 'ACTIVE']
const key = (o: Pick<Offer, 'kind' | 'id'>) => `${o.kind}:${o.id}`

/**
 * Ofertas (promoções e regras de carrinho) ligadas à campanha, com estado:
 * desliga uma a uma e liga outra por seleção. O servidor valida que a oferta
 * cabe na janela; o erro (`OFFER_OUTSIDE_CAMPAIGN_WINDOW`) aparece aqui.
 */
export function CampaignOffersPanel({ campaignId }: { campaignId: string }) {
  const t = useTranslations('Campaigns.offers')
  const f = useFormatters()
  const campaigns = useCampaignActions()
  const promotionActions = usePromotionActions()
  const ruleActions = useCartRuleActions()
  const [picked, setPicked] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const linkedPromotions = usePromotionsPage({ campaignId, limit: LIMIT })
  const linkedRules = useCartRulesPage({ campaignId, limit: LIMIT })
  const allPromotions = usePromotionsPage({ limit: LIMIT })
  const allRules = useCartRulesPage({ limit: LIMIT })

  const toOffers = (
    kind: Kind,
    items:
      | {
          id: string
          name: string
          status: string
          startsAt: string
          endsAt: string
          campaignId: string | null
        }[]
      | undefined
  ): Offer[] => (items ?? []).map((i) => ({ ...i, kind }))

  const linked = [
    ...toOffers('promotion', linkedPromotions.data?.items),
    ...toOffers('cart-rule', linkedRules.data?.items)
  ]
  const linkable = [
    ...toOffers('promotion', allPromotions.data?.items),
    ...toOffers('cart-rule', allRules.data?.items)
  ].filter((o) => !o.campaignId && LINKABLE.includes(o.status))

  async function run(action: () => Promise<unknown>, okFallback?: string) {
    setError(null)
    setBusy(true)
    try {
      await action()
      return true
    } catch (e) {
      setError(campaignErrorMessage(e, okFallback ?? t('error')))
      return false
    } finally {
      setBusy(false)
    }
  }

  const unlink = (offer: Offer) =>
    run(() =>
      campaigns.update(campaignId, {
        unlinkOffers: [{ kind: offer.kind, id: offer.id }]
      })
    )

  async function link() {
    const offer = linkable.find((o) => key(o) === picked)
    if (!offer) return
    const ok = await run(() =>
      offer.kind === 'promotion'
        ? promotionActions.update(offer.id, { campaignId })
        : ruleActions.update(offer.id, { campaignId })
    )
    if (ok) setPicked('')
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">{t('hint')}</p>

      {linked.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('empty')}</p>
      ) : (
        <ul aria-label={t('title')} className="flex flex-col gap-2">
          {linked.map((offer) => (
            <li
              key={key(offer)}
              className="flex items-center gap-2 rounded-lg border p-2 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{offer.name}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {t(`kinds.${offer.kind}`)} · {f.date(offer.startsAt)} –{' '}
                  {f.date(offer.endsAt)}
                </div>
              </div>
              <span
                data-status={offer.status}
                className="bg-muted rounded-full px-2 py-0.5 text-xs whitespace-nowrap"
              >
                {offer.status}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || offer.status === 'ENDED'}
                aria-label={`${t('unlink')}: ${offer.name}`}
                onClick={() => unlink(offer)}
              >
                <Link2Off />
                {t('unlink')}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        {linkable.length === 0 ? (
          <p className="text-muted-foreground text-xs">{t('noneToLink')}</p>
        ) : (
          <div className="flex gap-2">
            <select
              aria-label={t('linkLabel')}
              className={formControlClass}
              value={picked}
              onChange={(e) => setPicked(e.target.value)}
            >
              <option value="">{t('linkPlaceholder')}</option>
              {linkable.map((o) => (
                <option key={key(o)} value={key(o)}>
                  {o.name} ({t(`kinds.${o.kind}`)})
                </option>
              ))}
            </select>
            <Button type="button" disabled={!picked || busy} onClick={link}>
              {t('link')}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}
