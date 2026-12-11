'use client'

import { useState } from 'react'
import { MessageCircle, Phone, Inbox } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { OrderDetailDto, ResellerOrderDto } from '@/api/model'
import { ConfirmOrderDialog } from '@/components/orders/confirm-order-dialog'
import { OrderDetailPanel } from '@/components/orders/order-detail-panel'
import { OrderStatusChip } from '@/components/orders/order-status-chip'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { ListSkeleton } from '@/components/ui/list-skeleton'
import { Link } from '@/lib/i18n/navigation'
import { useMyOrders, useUpdateOrderStatus } from '@/hooks/use-orders'
import {
  formatBrPhone,
  phoneTelHref,
  phoneWhatsappHref
} from '@/lib/format-phone'
import {
  ORDER_STATUSES,
  type OrderAction,
  type OrderStatus,
  validNextStatuses
} from '@/lib/orders'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 20

type FilterId = 'ALL' | OrderStatus

const ACTION_VARIANT: Record<OrderAction, 'default' | 'outline'> = {
  CONTACTED: 'default',
  LOST: 'outline'
}

/** Cartão de um contato: peça, status, cliente, WhatsApp/Ligar e andamento. */
export function OrderCard({
  order,
  onChangeStatus,
  onOpen,
  isUpdating = false
}: {
  order: ResellerOrderDto
  onChangeStatus: (id: string, status: OrderAction) => void
  /** Abre o detalhe do pedido (itens e conferência). */
  onOpen?: (id: string) => void
  isUpdating?: boolean
}) {
  const t = useTranslations('MyOrders')
  const f = useFormatters()
  const phone = order.customer.phone
  const wa = phone ? phoneWhatsappHref(phone) : undefined
  const tel = phone ? phoneTelHref(phone) : undefined
  const actions = validNextStatuses(order.status)

  return (
    <li className="bg-card flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium" title={order.itemsSummary}>
            {order.itemsSummary}
          </p>
          <p className="text-muted-foreground text-xs">
            #{order.code} · {f.relative(order.createdAt)} ·{' '}
            <span className="tabular">{f.currency(order.total)}</span>
          </p>
        </div>
        <OrderStatusChip status={order.status} />
      </div>

      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{order.customer.name}</p>
        <p className="text-muted-foreground text-sm tabular">
          {phone ? formatBrPhone(phone) : t('noPhone')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {wa ? (
          <Button asChild variant="outline">
            <a href={wa} target="_blank" rel="noopener noreferrer">
              <MessageCircle />
              {t('whatsapp')}
            </a>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <MessageCircle />
            {t('whatsapp')}
          </Button>
        )}
        {tel ? (
          <Button asChild variant="outline">
            <a href={tel}>
              <Phone />
              {t('call')}
            </a>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <Phone />
            {t('call')}
          </Button>
        )}
      </div>

      {onOpen && (
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => onOpen(order.id)}
        >
          {t('details')}
        </Button>
      )}

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((status) => (
            <Button
              key={status}
              variant={ACTION_VARIANT[status]}
              className="flex-1"
              disabled={isUpdating}
              onClick={() => onChangeStatus(order.id, status)}
            >
              {t(`actions.${status}`)}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}

type MyOrdersViewProps = {
  orders: ResellerOrderDto[]
  total: number
  page: number
  isLoading: boolean
  isError: boolean
  filter: FilterId
  onFilterChange: (filter: FilterId) => void
  onPageChange: (page: number) => void
  onRetry: () => void
  onChangeStatus: (id: string, status: OrderAction) => void
  onOpen?: (id: string) => void
  isUpdating?: boolean
}

/** Tela pura (sem rede): lista, filtro, paginação e estados. */
export function MyOrdersView({
  orders,
  total,
  page,
  isLoading,
  isError,
  filter,
  onFilterChange,
  onPageChange,
  onRetry,
  onChangeStatus,
  onOpen,
  isUpdating
}: MyOrdersViewProps) {
  const t = useTranslations('MyOrders')
  const tStatuses = useTranslations('Orders.statuses')
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  // O filtro de status já foi aplicado no servidor: `orders` é a página filtrada.
  const visible = orders

  if (isError) {
    return (
      <div className="p-3 md:p-4">
        <ErrorState
          title={t('errorTitle')}
          description={t('errorDescription')}
          onRetry={onRetry}
        />
      </div>
    )
  }
  if (isLoading) {
    return (
      <div className="p-3 md:p-4">
        <ListSkeleton rows={4} />
      </div>
    )
  }
  if (total === 0 && filter === 'ALL') {
    return (
      <div className="p-3 md:p-4">
        <EmptyState
          icon={Inbox}
          title={t('emptyTitle')}
          description={t('empty')}
          action={
            <Button asChild variant="outline">
              <Link href="/my-space/settings">{t('goToSettings')}</Link>
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-3 md:p-4">
      <div
        role="group"
        aria-label={t('filterLabel')}
        className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]"
      >
        {(['ALL', ...ORDER_STATUSES] as FilterId[]).map((id) => (
          <Button
            key={id}
            size="sm"
            variant={filter === id ? 'default' : 'outline'}
            aria-pressed={filter === id}
            className="shrink-0"
            onClick={() => onFilterChange(id)}
          >
            {id === 'ALL' ? t('filterAll') : tStatuses(id)}
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          {t('emptyFilter')}
        </p>
      ) : (
        <ul className={cn('flex flex-col gap-3')}>
          {visible.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              isUpdating={isUpdating}
              onChangeStatus={onChangeStatus}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav
          aria-label={t('pagination')}
          className="flex items-center justify-between gap-2 pt-1"
        >
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            {t('previous')}
          </Button>
          <span className="text-muted-foreground text-sm">
            {t('pageOf', { page, pages })}
          </span>
          <Button
            variant="outline"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
          >
            {t('next')}
          </Button>
        </nav>
      )}
    </div>
  )
}

/** "Meus pedidos": orders de clientes do site atribuídos à revendedora. */
export function MyOrdersPage() {
  const t = useTranslations('MyOrders')
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState<FilterId>('ALL')
  const { data, isLoading, isError, refetch } = useMyOrders({
    page,
    limit: PAGE_SIZE,
    ...(filter === 'ALL' ? {} : { status: filter })
  })
  const update = useUpdateOrderStatus(queryClient)
  const [openId, setOpenId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<OrderDetailDto | null>(null)

  return (
    <>
      <MyOrdersView
        orders={data?.items ?? []}
        total={data?.total ?? 0}
        page={page}
        isLoading={isLoading}
        isError={isError}
        filter={filter}
        onFilterChange={(next) => {
          setFilter(next)
          setPage(1)
        }}
        onPageChange={setPage}
        onRetry={() => void refetch()}
        onChangeStatus={update.mutate}
        onOpen={setOpenId}
      />
      <Sheet
        open={openId !== null}
        onOpenChange={(open) => !open && setOpenId(null)}
      >
        <SheetContent
          side="right"
          className="w-full gap-0 p-0 sm:max-w-md"
          showCloseButton={false}
        >
          <SheetTitle className="sr-only">{t('details')}</SheetTitle>
          {openId && (
            <OrderDetailPanel
              orderId={openId}
              onClose={() => setOpenId(null)}
              onConfirm={(order) => {
                setOpenId(null)
                setConfirming(order)
              }}
            />
          )}
        </SheetContent>
      </Sheet>
      {confirming && (
        <ConfirmOrderDialog
          order={confirming}
          isAdmin={false}
          open
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  )
}
