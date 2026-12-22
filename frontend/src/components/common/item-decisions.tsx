'use client'

import { type ReactNode, useState } from 'react'
import { Check, Undo2, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { groupByModel } from '@/lib/group-by-model'
import { cn } from '@/lib/utils'

/** Situação de uma peça dentro de uma transferência ou devolução. */
export type ItemStatusValue =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'DONE'

export type ItemDecisionValue = 'ACCEPTED' | 'REJECTED' | 'CANCELLED'

export type ItemDecisionInput = {
  productId: string
  status: ItemDecisionValue
  reason?: string
}

const itemStatusStyles: Record<ItemStatusValue, string> = {
  PENDING: 'bg-badge-5 text-badge-text-5',
  ACCEPTED: 'bg-badge-3 text-badge-text-3',
  REJECTED: 'bg-badge-6 text-badge-text-6',
  CANCELLED: 'bg-muted text-muted-foreground',
  DONE: 'bg-badge-4 text-badge-text-4'
}

/** Selo da situação da peça. `doneLabel` varia: "Transferida" ou "Devolvida". */
export function ItemStatusBadge({
  status,
  doneLabel
}: {
  status: ItemStatusValue
  doneLabel: string
}) {
  const t = useTranslations('ItemDecisions')
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        itemStatusStyles[status]
      )}
    >
      {status === 'DONE' ? doneLabel : t(`statuses.${status}`)}
    </span>
  )
}

export type ItemRow = {
  productId: string
  /** Com ele, peças do mesmo modelo ficam sob um título só. */
  modelName?: string | null
  title: ReactNode
  subtitle?: ReactNode
  status: ItemStatusValue
  reason?: string | null
}

export type ItemPermissions = {
  accept?: boolean
  reject?: boolean
  cancel?: boolean
}

/** O que cabe a cada situação da peça (espelha `canDecideItem` do servidor). */
function allowed(
  status: ItemStatusValue,
  permissions: ItemPermissions
): ItemDecisionValue[] {
  const list: ItemDecisionValue[] = []
  if (permissions.accept && status === 'PENDING') list.push('ACCEPTED')
  const open = status === 'PENDING' || status === 'ACCEPTED'
  if (permissions.reject && open) list.push('REJECTED')
  if (permissions.cancel && open) list.push('CANCELLED')
  return list
}

/**
 * Lista de peças com a decisão de cada uma. Recusar e cancelar pedem um
 * motivo (opcional), porque a peça fica definitivamente fora do registro.
 */
export function ItemDecisionList({
  items,
  permissions,
  doneLabel,
  busy,
  onDecide
}: {
  items: ItemRow[]
  permissions: ItemPermissions
  doneLabel: string
  busy?: boolean
  onDecide: (decision: ItemDecisionInput) => void
}) {
  const t = useTranslations('ItemDecisions')
  const [asking, setAsking] = useState<{
    item: ItemRow
    status: 'REJECTED' | 'CANCELLED'
  } | null>(null)
  const [reason, setReason] = useState('')

  const close = () => {
    setAsking(null)
    setReason('')
  }

  const renderItem = (item: ItemRow, grouped = false) => {
    const actions = allowed(item.status, permissions)
    return (
      <li key={item.productId} className="py-2.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {!grouped && (
              <div className="truncate text-sm font-medium">{item.title}</div>
            )}
            {item.subtitle && (
              <div className="text-muted-foreground mt-0.5 text-xs">
                {item.subtitle}
              </div>
            )}
            {item.reason && (
              <div className="text-muted-foreground mt-1 text-xs italic">
                {t('reason', { reason: item.reason })}
              </div>
            )}
          </div>
          <ItemStatusBadge status={item.status} doneLabel={doneLabel} />
        </div>
        {actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {actions.includes('ACCEPTED') && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  onDecide({
                    productId: item.productId,
                    status: 'ACCEPTED'
                  })
                }
              >
                <Check />
                {t('accept')}
              </Button>
            )}
            {actions.includes('REJECTED') && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setAsking({ item, status: 'REJECTED' })}
              >
                <X />
                {t('reject')}
              </Button>
            )}
            {actions.includes('CANCELLED') && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setAsking({ item, status: 'CANCELLED' })}
              >
                <Undo2 />
                {t('cancel')}
              </Button>
            )}
          </div>
        )}
      </li>
    )
  }

  return (
    <>
      <ul className="divide-border divide-y">
        {groupByModel(items).map(({ key, name, items: pieces }) =>
          pieces.length === 1 ? (
            renderItem(pieces[0])
          ) : (
            <li key={key} className="py-2.5">
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {name}
                </span>
                <span className="text-muted-foreground pt-0.5 text-xs tabular">
                  ×{pieces.length}
                </span>
              </div>
              <ul className="mt-1 border-l pl-3">
                {pieces.map((piece) => renderItem(piece, true))}
              </ul>
            </li>
          )
        )}
      </ul>

      <Dialog open={asking !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {asking ? t(`ask.${asking.status}.title`) : ''}
            </DialogTitle>
            <DialogDescription>
              {asking ? t(`ask.${asking.status}.description`) : ''}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            maxLength={200}
            placeholder={t('reasonPlaceholder')}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('back')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (asking) {
                  onDecide({
                    productId: asking.item.productId,
                    status: asking.status,
                    reason: reason.trim() || undefined
                  })
                }
                close()
              }}
            >
              {asking ? t(`ask.${asking.status}.confirm`) : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
