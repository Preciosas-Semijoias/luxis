'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronRight, Circle, X } from 'lucide-react'
import type {
  GetSalesPageParams,
  GetShipmentsPageParams,
  GetUsersPageParams
} from '@/api/model'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { Link } from '@/lib/i18n/navigation'
import { useBatchesSummary } from '@/hooks/use-batches'
import { useGetModels } from '@/hooks/use-product-models'
import { useSalesPage } from '@/hooks/use-sales'
import { useShipmentsPage } from '@/hooks/use-shipments'
import { useGetSuppliers } from '@/hooks/use-suppliers'
import { useUsersPage } from '@/hooks/use-users'

const DISMISS_KEY = 'preciosas-getting-started-dismissed'

type ChecklistItem = {
  key: 'supplier' | 'model' | 'batch' | 'reseller' | 'shipment' | 'sale'
  done: boolean
  href: string
}

/**
 * "Primeiros passos" da administradora: botão compacto no cabeçalho (com o
 * progresso) que abre o checklist num popover. O checklist é derivado das
 * listas que o app já carrega e some quando tudo estiver feito ou quando ela
 * dispensar.
 */
export function GettingStartedButton() {
  const t = useTranslations('GettingStarted')
  const [dismissed, setDismissed] = useState(true)
  const [open, setOpen] = useState(false)

  const suppliers = useGetSuppliers()
  const models = useGetModels()
  const batches = useBatchesSummary()
  // Só precisamos saber se existe ao menos um: página de 1 item com filtro.
  const users = useUsersPage({
    page: 1,
    limit: 1,
    status: ['ACTIVE'],
    role: ['RESELLER']
  } as GetUsersPageParams)
  const shipments = useShipmentsPage({
    page: 1,
    limit: 1,
    status: ['DELIVERED']
  } as GetShipmentsPageParams)
  const sales = useSalesPage({
    page: 1,
    limit: 1,
    status: [
      'CONFIRMED',
      'INSTALLMENTS_PENDING',
      'INSTALLMENTS_PAID',
      'INSTALLMENTS_OVERDUE'
    ]
  } as GetSalesPageParams)

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === 'true')
    } catch {
      setDismissed(false)
    }
  }, [])

  const queries = [suppliers, models, batches, users, shipments, sales]
  // Só mostra depois de ter todos os dados, para o checklist não piscar.
  const ready = queries.every((q) => q.isSuccess)
  if (dismissed || !ready) return null

  const items: ChecklistItem[] = [
    {
      key: 'supplier',
      done: (suppliers.data?.length ?? 0) > 0,
      href: '/home/suppliers'
    },
    {
      key: 'model',
      done: (models.data?.length ?? 0) > 0,
      href: '/home/batches/create'
    },
    {
      key: 'batch',
      done: (batches.data?.length ?? 0) > 0,
      href: '/home/batches'
    },
    {
      key: 'reseller',
      done: (users.data?.total ?? 0) > 0,
      href: '/home/users'
    },
    {
      key: 'shipment',
      done: (shipments.data?.total ?? 0) > 0,
      href: '/home/shipments'
    },
    {
      key: 'sale',
      done: (sales.data?.total ?? 0) > 0,
      href: '/home/sales'
    }
  ]

  const doneCount = items.filter((item) => item.done).length
  if (doneCount === items.length) return null

  const nextKey = items.find((item) => !item.done)?.key

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, 'true')
    } catch {
      // sem localStorage: some só nesta sessão
    }
    setDismissed(true)
    setOpen(false)
  }

  const progressLabel = t('progress', { done: doneCount, total: items.length })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`${t('title')}: ${progressLabel}`}
        >
          <ProgressRing value={doneCount / items.length} />
          <span className="hidden lg:inline">{t('title')}</span>
          <span className="text-muted-foreground tabular">
            {doneCount}/{items.length}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(22rem,calc(100vw-1.5rem))] gap-3 p-3"
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{t('title')}</p>
            <p className="text-muted-foreground text-xs">{t('description')}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleDismiss}
            aria-label={t('dismissLabel')}
            title={t('dismiss')}
          >
            <X />
          </Button>
        </div>
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">{progressLabel}</p>
          <Progress
            value={(doneCount / items.length) * 100}
            className="h-1.5"
            aria-label={progressLabel}
          />
        </div>
        <ol className="-mx-1 space-y-0.5">
          {items.map((item) => {
            const content = (
              <>
                {item.done ? (
                  <Check
                    className="mt-0.5 size-4 shrink-0 text-green-600"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className={cn(
                      'mt-0.5 size-4 shrink-0',
                      item.key === nextKey
                        ? 'text-primary'
                        : 'text-muted-foreground'
                    )}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'text-sm leading-tight font-medium',
                      item.done && 'text-muted-foreground line-through'
                    )}
                  >
                    {t(`items.${item.key}.title`)}
                    {item.done && (
                      <span className="sr-only"> ({t('doneBadge')})</span>
                    )}
                  </p>
                  {!item.done && (
                    <p className="text-muted-foreground text-xs">
                      {t(`items.${item.key}.description`)}
                    </p>
                  )}
                </div>
                {!item.done && (
                  <ChevronRight
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </>
            )
            return (
              <li key={item.key}>
                {item.done ? (
                  <div className="flex items-start gap-2.5 rounded-md px-1.5 py-1">
                    {content}
                  </div>
                ) : (
                  <Link
                    href={item.href as '/home'}
                    onClick={() => setOpen(false)}
                    aria-label={t(`items.${item.key}.action`)}
                    className={cn(
                      'hover:bg-muted flex items-start gap-2.5 rounded-md px-1.5 py-1.5 transition-colors',
                      item.key === nextKey && 'bg-muted/60'
                    )}
                  >
                    {content}
                  </Link>
                )}
              </li>
            )
          })}
        </ol>
      </PopoverContent>
    </Popover>
  )
}

function ProgressRing({ value }: { value: number }) {
  const circumference = 2 * Math.PI * 6
  return (
    <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        strokeWidth="2.5"
        className="stroke-muted"
      />
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value)}
        className="stroke-primary"
      />
    </svg>
  )
}
