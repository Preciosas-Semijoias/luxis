'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { PublicOrderDto } from '@/api/model'
import { checkSession, createOrder } from '@/lib/account-api'
import { useSession } from '../account/SessionProvider'
import { FormMessage } from '../account/fields'
import { useCatalogScope } from '../scope/CatalogScopeProvider'
import { isCouponDead } from '@/lib/cart'
import { Button } from '../ui/Button'
import { useCouponHintText } from './CouponField'
import { useCart } from './CartProvider'
import { OrderPlaced } from './OrderPlaced'

type Phase =
  | { name: 'idle' }
  | { name: 'loading' }
  | { name: 'done'; order: PublicOrderDto }
  | { name: 'error'; message: string }

// Fechar o carrinho: cria o pedido (só slug e quantidade vão no corpo; o
// servidor cota o preço) e leva ao WhatsApp. A página do carrinho consulta a
// sessão no navegador.
//
// Como o WhatsApp abre: depois da resposta do POST o navegador pode bloquear
// `window.open` (não é mais um clique direto, sobretudo no iOS). Em vez de
// depender disso, o sucesso mostra o código do pedido e um LINK gerado com o
// `waUrl` ("Abrir o WhatsApp"): o toque da cliente abre o app/aba sem bloqueio
// (target=_blank + noopener) e é ele que chama `wa-opened`, então o registro
// só acontece quando o WhatsApp realmente foi aberto.
//
// `onOutcome` avisa o pai quando há algo a mostrar mesmo com o carrinho vazio
// (pedido feito ou peças removidas), para este componente não sumir.
export function CheckoutButton({
  onOutcome
}: {
  onOutcome?: (outcome: 'placed' | 'notice') => void
}) {
  const t = useTranslations('Cart.checkout')
  const tc = useTranslations('Catalog')
  const { code, href } = useCatalogScope()
  const cartPath = href('/carrinho')
  const router = useRouter()
  const { status, setStatus } = useSession()
  const { items, removeMany, clear, coupon, setCoupon } = useCart()
  const couponHint = useCouponHintText()
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })

  const toLogin = () =>
    router.push(`/conta/entrar?next=${encodeURIComponent(cartPath)}`)

  const click = async () => {
    if (items.length === 0) return
    setPhase({ name: 'loading' })

    // Estado ainda neutro (clicou antes da checagem terminar): confere agora.
    let authenticated = status === 'authenticated'
    if (status === 'unknown') {
      authenticated = await checkSession()
      setStatus(authenticated ? 'authenticated' : 'anonymous')
    }
    if (!authenticated) {
      setPhase({ name: 'idle' })
      return toLogin()
    }

    const result = await createOrder({
      items: items.map(({ slug, quantity }) => ({ slug, quantity })),
      ...(coupon ? { coupon } : {}),
      ...(code ? { catalogCode: code } : {})
    })
    if (result.ok && result.data) {
      clear()
      onOutcome?.('placed')
      return setPhase({ name: 'done', order: result.data })
    }
    if (result.status === 401) {
      setStatus('anonymous')
      setPhase({ name: 'idle' })
      return toLogin()
    }
    if (result.status === 409 && result.error === 'PROFILE_INCOMPLETE') {
      setPhase({ name: 'idle' })
      return router.push(
        `/conta/criar?etapa=perfil&next=${encodeURIComponent(cartPath)}`
      )
    }
    if (result.status === 409 && result.error === 'CATALOG_UNAVAILABLE') {
      // O link deixou de valer: nenhum pedido criado e o carrinho fica.
      return setPhase({ name: 'error', message: tc('unavailable') })
    }
    if (result.status === 409 && result.error === 'ITEMS_UNAVAILABLE') {
      const listed = (result.data as { unavailableSlugs?: unknown } | null)
        ?.unavailableSlugs
      const slugs = Array.isArray(listed)
        ? listed.filter((slug): slug is string => typeof slug === 'string')
        : []
      removeMany(slugs)
      onOutcome?.('notice')
      return setPhase({ name: 'error', message: t('errors.unavailable') })
    }
    if (result.status === 409 && result.error === 'COUPON_NOT_APPLIED') {
      // Nenhum pedido foi criado: o carrinho fica como está e nada abre.
      const hint = (
        result.data as { hint?: { kind?: unknown; message?: unknown } } | null
      )?.hint
      const kind = typeof hint?.kind === 'string' ? hint.kind : ''
      if (isCouponDead(kind)) setCoupon(null)
      const fallback =
        typeof hint?.message === 'string' ? hint.message : t('errors.generic')
      return setPhase({
        name: 'error',
        message: kind ? couponHint(kind, fallback) : fallback
      })
    }
    const message = result.network
      ? t('errors.network')
      : result.status === 404
        ? t('errors.notFound')
        : result.status === 429
          ? t('errors.rate')
          : t('errors.generic')
    setPhase({ name: 'error', message })
  }

  if (phase.name === 'done') return <OrderPlaced order={phase.order} />

  const loading = phase.name === 'loading'
  return (
    <div className="flex flex-col gap-3">
      <Button
        size="lg"
        onClick={click}
        disabled={loading || items.length === 0}
        aria-busy={loading}
      >
        {loading ? t('loading') : t('cta')}
      </Button>
      {phase.name === 'error' && (
        <FormMessage tone="error">{phase.message}</FormMessage>
      )}
    </div>
  )
}
