'use client'

import { useState } from 'react'
import { Copy, Pencil, Power } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PromotionDto, PromotionTargetDto } from '@/api/model'
import {
  DetailBody,
  DetailDivider,
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailSection,
  DetailStats,
  IconAction
} from '@/components/data-table/detail-panel'
import { PromotionStatusChip } from '@/components/promotions/promotion-status-chip'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useFormatters } from '@/lib/use-formatters'

/** Rótulo do alvo: modelo, categoria ou catálogo todo. */
export function useTargetLabel() {
  const t = useTranslations('Promotions')
  return (target: PromotionTargetDto) =>
    target.productModelName ?? target.categoryName ?? t('allCatalog')
}

function TargetBlock({
  target,
  kind
}: {
  target: PromotionTargetDto
  kind: PromotionDto['kind']
}) {
  const t = useTranslations('Promotions')
  const f = useFormatters()
  const label = useTargetLabel()
  const value =
    kind === 'FIXED_PRICE'
      ? f.currency(target.value)
      : `${f.amount(target.value)}%`
  const stats: [string, string][] = [
    [t('target.consumed'), f.number(target.consumed)],
    [t('target.reserved'), f.number(target.reserved)],
    [
      t('target.remaining'),
      target.remaining === null ? '—' : f.number(target.remaining)
    ],
    [
      t('target.limit'),
      target.unitLimit === null ? '—' : f.number(target.unitLimit)
    ]
  ]
  return (
    <li className="space-y-2 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium">
          {label(target)}
        </span>
        <span className="text-sm font-semibold tabular">{value}</span>
      </div>
      {target.basePrice !== null && (
        <p className="text-muted-foreground text-xs">
          {t('target.basePrice')}: {f.currency(target.basePrice)}
        </p>
      )}
      <dl className="grid grid-cols-4 gap-2">
        {stats.map(([name, amount]) => (
          <div key={name} className="min-w-0">
            <dt className="text-muted-foreground truncate text-[10px] tracking-wider uppercase">
              {name}
            </dt>
            <dd className="text-sm font-medium tabular">{amount}</dd>
          </div>
        ))}
      </dl>
    </li>
  )
}

/**
 * Detalhe da promoção. "Encerrar" e "Duplicar" ficam só aqui, cada um com
 * confirmação; encerrada à mão não oferece "Encerrar".
 */
export function PromotionDetailPanel({
  promotion,
  onClose,
  onNext,
  onPrevious,
  onEdit,
  onEnd,
  onDuplicate
}: {
  promotion: PromotionDto
  onClose?: () => void
  onNext?: () => void
  onPrevious?: () => void
  onEdit: (promotion: PromotionDto) => void
  onEnd: (id: string) => Promise<unknown>
  onDuplicate: (id: string) => Promise<unknown>
}) {
  const t = useTranslations('Promotions')
  const f = useFormatters()
  const [confirm, setConfirm] = useState<'end' | 'duplicate' | null>(null)
  const canEnd = promotion.endedAt === null

  const run = async (action: 'end' | 'duplicate') => {
    setConfirm(null)
    try {
      await (action === 'end' ? onEnd : onDuplicate)(promotion.id)
    } catch {
      // o hook já avisou o erro
    }
  }

  return (
    <DetailPanel>
      <DetailHeader
        overline={t('overline')}
        title={promotion.name}
        subtitle={<PromotionStatusChip status={promotion.status} />}
        onClose={onClose}
        onNext={onNext}
        onPrevious={onPrevious}
        actions={
          <IconAction label={t('edit')} onClick={() => onEdit(promotion)}>
            <Pencil />
          </IconAction>
        }
      />
      <DetailStats
        items={[
          {
            label: t('kind'),
            value: t(`kinds.${promotion.kind}`)
          },
          { label: t('starts'), value: f.dateShort(promotion.startsAt) },
          {
            label: t('ends'),
            value: f.dateShort(promotion.endedAt ?? promotion.endsAt)
          }
        ]}
      />
      <DetailDivider />
      <DetailBody>
        <DetailSection title={t('targetsTitle')}>
          <ul className="divide-y">
            {promotion.targets.map((target) => (
              <TargetBlock
                key={target.id}
                target={target}
                kind={promotion.kind}
              />
            ))}
          </ul>
        </DetailSection>
        <p className="text-muted-foreground pb-2 text-xs">
          {f.dateTime(promotion.startsAt)} — {f.dateTime(promotion.endsAt)}
          {promotion.endedAt && (
            <>
              {' · '}
              {t('endedAt')} {f.dateTime(promotion.endedAt)}
            </>
          )}
        </p>
      </DetailBody>
      <DetailDivider />
      <DetailFooter>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setConfirm('duplicate')}
          >
            <Copy />
            {t('duplicate')}
          </Button>
          {canEnd && (
            <Button
              variant="outline"
              className="text-text-destructive hover:text-text-destructive min-h-11"
              onClick={() => setConfirm('end')}
            >
              <Power />
              {t('end')}
            </Button>
          )}
        </div>
      </DetailFooter>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === 'end'
                ? t('endConfirm.title')
                : t('duplicateConfirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'end'
                ? t('endConfirm.description', { name: promotion.name })
                : t('duplicateConfirm.description', { name: promotion.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="secondary"
              className="min-h-11"
              onClick={() => setConfirm(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant={confirm === 'end' ? 'destructive' : 'default'}
              className="min-h-11"
              onClick={() => confirm && run(confirm)}
            >
              {confirm === 'end'
                ? t('endConfirm.confirm')
                : t('duplicateConfirm.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DetailPanel>
  )
}
