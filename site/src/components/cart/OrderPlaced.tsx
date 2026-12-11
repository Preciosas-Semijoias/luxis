'use client'

import { useTranslations } from 'next-intl'
import type { PublicOrderDto } from '@/api/model'
import { markWaOpened } from '@/lib/account-api'
import { FormMessage } from '../account/fields'
import { buttonClasses } from '../ui/Button'

// Pedido criado. Não mostra preço nem total: o valor é combinado no WhatsApp.
// O código é lido em voz alta na conversa, por isso fica grande e legível.
export function OrderPlaced({ order }: { order: PublicOrderDto }) {
  const t = useTranslations('Cart.checkout')
  return (
    <div className="flex flex-col gap-3">
      <FormMessage tone="success">
        {t('sentPrefix')}
        <strong className="font-mono text-xl tracking-widest">
          {order.code}
        </strong>
      </FormMessage>
      <a
        href={order.waUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          void markWaOpened(order.code)
        }}
        className={buttonClasses('primary', 'lg')}
      >
        {t('openWhatsapp')}
      </a>
      <p className="text-sm text-muted">{t('openHint')}</p>
    </div>
  )
}
