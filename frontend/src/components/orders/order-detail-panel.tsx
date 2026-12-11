'use client'

import type { ReactNode } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { OrderDetailDto } from '@/api/model'
import {
  DetailBody,
  DetailDivider,
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailSection,
  DetailTotal
} from '@/components/data-table/detail-panel'
import {
  type ItemAvailability,
  OrderItemsChecklist
} from '@/components/orders/order-items-checklist'
import { OrderStatusChip } from '@/components/orders/order-status-chip'
import { Button } from '@/components/ui/button'
import {
  useOrder,
  useSetOrderItemAvailability,
  useUpdateOrderStatus
} from '@/hooks/use-orders'
import {
  formatBrPhone,
  phoneTelHref,
  phoneWhatsappHref
} from '@/lib/format-phone'
import { validNextStatuses } from '@/lib/orders'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'

/**
 * Detalhe do pedido (admin e revendedora): cliente, itens com conferência
 * "Tenho / Não tenho", total e andamento. `onConfirm` só aparece em pedido
 * NOVO ou CONTATADO e só se a tela souber confirmar (o botão não existe sem ele).
 */
export function OrderDetailPanel({
  orderId,
  onClose,
  onNext,
  onPrevious,
  onConfirm,
  extra
}: {
  orderId: string
  onClose?: () => void
  onNext?: () => void
  onPrevious?: () => void
  onConfirm?: (order: OrderDetailDto) => void
  /** Seção extra do miolo (dados internos que só a administração vê). */
  extra?: ReactNode
}) {
  const t = useTranslations('OrderDetail')
  const f = useFormatters()
  const queryClient = useQueryClient()
  const { data: order, isLoading, isError, refetch } = useOrder(orderId)
  const setAvailability = useSetOrderItemAvailability()
  const updateStatus = useUpdateOrderStatus(queryClient)

  if (!order) {
    return (
      <DetailPanel>
        <DetailHeader
          overline={t('overline')}
          title={isLoading ? t('loading') : t('loadError')}
          onClose={onClose}
          onNext={onNext}
          onPrevious={onPrevious}
        />
        {isError && (
          <div className="px-5">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => void refetch()}
            >
              {t('retry')}
            </Button>
          </div>
        )}
      </DetailPanel>
    )
  }

  const phone = order.customer.phone
  const wa = phone ? phoneWhatsappHref(phone) : undefined
  const tel = phone ? phoneTelHref(phone) : undefined
  const next = validNextStatuses(order.status)
  const canConfirm =
    !!onConfirm && (order.status === 'NEW' || order.status === 'CONTACTED')
  const pendingItemId = setAvailability.isPending
    ? setAvailability.variables?.itemId
    : null

  return (
    <DetailPanel>
      <DetailHeader
        overline={t('overline')}
        title={`#${order.code}`}
        subtitle={f.dateTime(order.createdAt)}
        onClose={onClose}
        onNext={onNext}
        onPrevious={onPrevious}
      />
      <div className="flex flex-wrap items-center gap-2 px-5 pb-2">
        <OrderStatusChip status={order.status} />
        {order.migrated && (
          <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap">
            {t('migrated')}
          </span>
        )}
        <span className="text-muted-foreground text-xs">
          {t(`assignedTo.${order.assignedTo}`)}
        </span>
      </div>
      <DetailDivider />
      <DetailBody>
        <DetailSection title={t('customer')}>
          <DetailField label={t('name')} value={order.customer.name} />
          <DetailField
            label={t('phone')}
            value={phone ? formatBrPhone(phone) : t('noPhone')}
          />
          {(wa || tel) && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              {wa && (
                <Button asChild variant="outline" className="min-h-11">
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    <MessageCircle />
                    {t('whatsapp')}
                  </a>
                </Button>
              )}
              {tel && (
                <Button asChild variant="outline" className="min-h-11">
                  <a href={tel}>
                    <Phone />
                    {t('call')}
                  </a>
                </Button>
              )}
            </div>
          )}
        </DetailSection>
        <DetailSection title={t('items')}>
          <OrderItemsChecklist
            items={order.items}
            pendingItemId={pendingItemId}
            onChange={(itemId: string, availability: ItemAvailability) =>
              setAvailability.mutate({
                id: order.id,
                itemId,
                data: { availability }
              })
            }
          />
        </DetailSection>
        {order.appliedRules.length > 0 && (
          <DetailSection title={t('appliedRules')}>
            <ul data-testid="applied-rules" className="divide-y">
              {order.appliedRules.map((rule, index) => (
                <li
                  key={`${rule.code ?? 'auto'}-${index}`}
                  className="flex items-start justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium break-words">{rule.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {rule.code ? (
                        <span className="font-mono">{rule.code}</span>
                      ) : (
                        t('automatic')
                      )}
                    </p>
                  </div>
                  <span className="font-medium tabular">
                    {t('discountValue', { value: f.currency(rule.discount) })}
                  </span>
                </li>
              ))}
            </ul>
          </DetailSection>
        )}
        {extra}
        <div data-testid="order-total">
          <DetailTotal label={t('total')} value={f.currency(order.total)} />
        </div>
      </DetailBody>
      {(next.length > 0 || canConfirm) && (
        <>
          <DetailDivider />
          <DetailFooter>
            <div className="space-y-2">
              {next.length > 0 && (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-2">
                  {next.map((status) => (
                    <Button
                      key={status}
                      variant="outline"
                      disabled={updateStatus.isPending}
                      className={cn(
                        'min-h-11 min-w-0',
                        status === 'LOST' &&
                          'text-text-destructive hover:text-text-destructive'
                      )}
                      onClick={() =>
                        updateStatus.mutate(order.id, status, {
                          portfolio: order.assignedTo === 'RESELLER'
                        })
                      }
                    >
                      {t(`actions.${status}`)}
                    </Button>
                  ))}
                </div>
              )}
              {canConfirm && (
                <Button
                  className="min-h-11 w-full rounded-full"
                  onClick={() => onConfirm(order)}
                >
                  {t('confirm')}
                </Button>
              )}
            </div>
          </DetailFooter>
        </>
      )}
    </DetailPanel>
  )
}
