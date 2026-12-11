'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import { useTranslations } from 'next-intl'
import type {
  CampaignDto,
  CampaignOfferRefDto,
  CampaignWindowPreviewDto
} from '@/api/model'
import { FormDateTimePicker } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  campaignErrorMessage,
  useCampaignActions,
  useCampaignWindowPreview
} from '@/hooks/use-campaigns'
import { useFormatters } from '@/lib/use-formatters'

const toLocal = (iso: string) => format(new Date(iso), "yyyy-MM-dd'T'HH:mm")
const key = (o: Pick<CampaignOfferRefDto, 'kind' | 'id'>) => `${o.kind}:${o.id}`

type Props = {
  campaign: CampaignDto
  open: boolean
  onClose: () => void
  /** "Encerrar antes": abre com o fim em agora. */
  endNow?: boolean
  /** Janela gravada: quem abriu atualiza o que mostra. */
  onApplied?: (campaign: CampaignDto) => void
}

function OfferList({
  offers,
  checked,
  onToggle,
  checkLabel
}: {
  offers: CampaignOfferRefDto[]
  checked?: Set<string>
  onToggle?: (offer: CampaignOfferRefDto) => void
  checkLabel?: (offer: CampaignOfferRefDto) => string
}) {
  const t = useTranslations('Campaigns.windowDialog.kinds')
  const f = useFormatters()
  return (
    <ul className="flex flex-col gap-1.5">
      {offers.map((offer) => (
        <li key={key(offer)} className="flex items-center gap-2 text-sm">
          {onToggle && checked && (
            <Checkbox
              aria-label={checkLabel?.(offer) ?? offer.name}
              checked={checked.has(key(offer))}
              onCheckedChange={() => onToggle(offer)}
            />
          )}
          <span className="min-w-0 flex-1 truncate font-medium">
            {offer.name}
          </span>
          <span className="text-muted-foreground shrink-0 text-xs">
            {t(offer.kind)} · {f.date(offer.startsAt)} – {f.date(offer.endsAt)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Altera a janela da campanha mostrando antes o efeito nas ofertas ligadas
 * (encurtar, estender, ficar de fora, conflito). Só depois de "Ver o efeito"
 * libera a confirmação, e só então chama `updateCampaign`, com as ofertas
 * marcadas para estender e as marcadas para desligar.
 */
export function CampaignWindowDialog({
  campaign,
  open,
  onClose,
  endNow,
  onApplied
}: Props) {
  const t = useTranslations('Campaigns.windowDialog')
  const actions = useCampaignActions()
  const { preview, isPending } = useCampaignWindowPreview()
  const [startsAt, setStartsAt] = useState(() => toLocal(campaign.startsAt))
  const [endsAt, setEndsAt] = useState(() =>
    toLocal(endNow ? new Date().toISOString() : campaign.endsAt)
  )
  const [result, setResult] = useState<CampaignWindowPreviewDto | null>(null)
  const [extend, setExtend] = useState<Set<string>>(new Set())
  const [unlink, setUnlink] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const valid =
    !!startsAt &&
    !!endsAt &&
    new Date(endsAt).getTime() > new Date(startsAt).getTime()

  const edit = (setter: (v: string) => void) => (value: string) => {
    setter(value)
    setResult(null)
    setExtend(new Set())
    setUnlink(new Set())
    setError(null)
  }
  const toggle =
    (set: Set<string>, setter: (s: Set<string>) => void) =>
    (offer: CampaignOfferRefDto) => {
      const next = new Set(set)
      if (!next.delete(key(offer))) next.add(key(offer))
      setter(next)
    }

  async function runPreview() {
    setError(null)
    try {
      setResult(
        await preview(campaign.id, {
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString()
        })
      )
    } catch (e) {
      setError(campaignErrorMessage(e, t('error')))
    }
  }

  async function confirm() {
    if (!result || result.conflict) return
    setSaving(true)
    setError(null)
    try {
      const pick = (list: CampaignOfferRefDto[], on: Set<string>) =>
        list
          .filter((o) => on.has(key(o)))
          .map((o) => ({ kind: o.kind, id: o.id }))
      const updated = await actions.update(campaign.id, {
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        extendOffers: pick(result.extendable, extend),
        unlinkOffers: pick(result.shorten, unlink)
      })
      onApplied?.(updated)
      onClose()
    } catch (e) {
      setError(campaignErrorMessage(e, t('error')))
    } finally {
      setSaving(false)
    }
  }

  const affected =
    result &&
    result.shorten.length + result.extendable.length + result.outside.length > 0

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{endNow ? t('endEarly') : t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t('startsAt')}
            <FormDateTimePicker value={startsAt} onChange={edit(setStartsAt)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t('endsAt')}
            <FormDateTimePicker value={endsAt} onChange={edit(setEndsAt)} />
          </label>
        </div>
        {!valid && (
          <p role="note" className="text-muted-foreground text-xs">
            {t('invalid')}
          </p>
        )}

        <div>
          <Button
            type="button"
            variant="outline"
            disabled={!valid || isPending}
            onClick={runPreview}
          >
            {isPending ? t('previewing') : t('preview')}
          </Button>
        </div>

        {result?.conflict && (
          <p role="alert" className="text-destructive text-sm">
            {t('conflict', { name: result.conflict.name })}
          </p>
        )}

        {result && !result.conflict && (
          <div className="flex flex-col gap-4">
            {!affected && (
              <p className="text-muted-foreground text-sm">{t('nothing')}</p>
            )}
            {result.shorten.length > 0 && (
              <section
                aria-label={t('shortenTitle', { count: result.shorten.length })}
              >
                <h3 className="text-sm font-semibold">
                  {t('shortenTitle', { count: result.shorten.length })}
                </h3>
                <p className="text-muted-foreground mb-2 text-xs">
                  {t('shortenHint')}
                </p>
                <OfferList
                  offers={result.shorten}
                  checked={unlink}
                  onToggle={toggle(unlink, setUnlink)}
                  checkLabel={(o) => `${t('unlinkInstead')}: ${o.name}`}
                />
              </section>
            )}
            {result.extendable.length > 0 && (
              <section
                aria-label={t('extendTitle', {
                  count: result.extendable.length
                })}
              >
                <h3 className="text-sm font-semibold">
                  {t('extendTitle', { count: result.extendable.length })}
                </h3>
                <p className="text-muted-foreground mb-2 text-xs">
                  {t('extendHint')}
                </p>
                <OfferList
                  offers={result.extendable}
                  checked={extend}
                  onToggle={toggle(extend, setExtend)}
                />
              </section>
            )}
            {result.outside.length > 0 && (
              <section
                aria-label={t('outsideTitle', { count: result.outside.length })}
              >
                <h3 className="text-sm font-semibold">
                  {t('outsideTitle', { count: result.outside.length })}
                </h3>
                <p className="text-muted-foreground mb-2 text-xs">
                  {t('outsideHint')}
                </p>
                <OfferList offers={result.outside} />
              </section>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            type="button"
            disabled={!result || !!result.conflict || saving}
            onClick={confirm}
          >
            {t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
