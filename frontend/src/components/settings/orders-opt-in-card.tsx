'use client'

import { useId } from 'react'
import { MapPinOff, ShieldCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { Card, CardContent } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import {
  useMyOrdersOptIn,
  useUpdateMyOrdersOptIn
} from '@/hooks/use-orders-opt-in'
import { useAuthStore } from '@/stores/use-auth-store'

export type OrdersOptInLabels = {
  title: string
  description: string
  privacy: string
  noLocationTitle: string
  noLocationBody: string
  loadError: string
}

type OrdersOptInViewProps = {
  checked: boolean
  hasLocation: boolean
  pending?: boolean
  loadFailed?: boolean
  labels: OrdersOptInLabels
  onChange: (enabled: boolean) => void
}

/** Cartão puro (sem rede), reutilizado pela tela e pelo teste. Celular primeiro. */
export function OrdersOptInView({
  checked,
  hasLocation,
  pending = false,
  loadFailed = false,
  labels,
  onChange
}: OrdersOptInViewProps) {
  const switchId = useId()
  const descId = useId()

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label
              htmlFor={switchId}
              className="block text-sm ordering-snug font-medium"
            >
              {labels.title}
            </label>
            <p id={descId} className="text-muted-foreground text-sm">
              {labels.description}
            </p>
          </div>
          <Switch
            id={switchId}
            aria-describedby={descId}
            checked={checked}
            disabled={pending || loadFailed}
            onCheckedChange={onChange}
            className="mt-1 shrink-0"
          />
        </div>

        <p className="text-muted-foreground flex items-start gap-2 text-xs">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{labels.privacy}</span>
        </p>

        {loadFailed ? (
          <p role="alert" className="text-destructive text-sm">
            {labels.loadError}
          </p>
        ) : null}

        {!hasLocation && !loadFailed ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
          >
            <MapPinOff
              className="mt-0.5 size-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="font-medium">{labels.noLocationTitle}</p>
              <p className="text-muted-foreground">{labels.noLocationBody}</p>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

/** "Receber contatos de clientes do site" em Meu espaço (só RESELLER). */
export function OrdersOptInCard() {
  const t = useTranslations('OrdersOptIn')
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const role = useAuthStore((state) => state.user?.role)
  const isReseller = role === 'RESELLER'
  const state = useMyOrdersOptIn(userId, isReseller)
  const update = useUpdateMyOrdersOptIn(queryClient, userId)

  if (!isReseller) return null

  return (
    <OrdersOptInView
      checked={state.ordersOptIn}
      hasLocation={state.hasLocation}
      pending={update.isPending || state.isLoading}
      loadFailed={state.isError}
      onChange={(enabled) => update.mutate(enabled)}
      labels={{
        title: t('title'),
        description: t('description'),
        privacy: t('privacy'),
        noLocationTitle: t('noLocationTitle'),
        noLocationBody: t('noLocationBody'),
        loadError: t('loadError')
      }}
    />
  )
}
