'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { PublicCatalogItemDto } from '@/api/model'
import { API_BASE } from '@/lib/account-api'
import { isCouponDead, isCouponInactive } from '@/lib/cart'
import { useSession } from '../account/SessionProvider'
import { useCatalogScope } from '../scope/CatalogScopeProvider'
import { ScopedButton } from '../scope/ScopedButton'
import { isPromotionLive, priceLines } from '@/lib/promotion'
import { sumQuoteLines, useCartQuote } from '@/lib/use-cart-quote'
import { formatPrice } from '../../app/_lib/price'
import { Button } from '../ui/Button'
import { ProductPhoto } from '../ui/ProductPhoto'
import { cn } from '../ui/cn'
import { Container, Section } from '../ui/Container'
import { useCart } from './CartProvider'
import { CheckoutButton } from './CheckoutButton'
import { CouponField } from './CouponField'
import { DiscountSummary } from './DiscountSummary'
import { usePromotionNow } from '@/lib/use-promotion-now'
import { PriceLines } from './PriceLines'
import { QuantityStepper } from './QuantityStepper'

// `null` = não resolveu (404, erro ou rede): a linha vira "Peça indisponível".
type Resolved = PublicCatalogItemDto | null

// No link, a peça vem do catálogo da revendedora.
async function fetchItem(slug: string, code: string | null): Promise<Resolved> {
  const base = code ? `reseller-catalogs/${code}/items` : 'catalog'
  try {
    const res = await fetch(`${API_BASE}/${base}/${encodeURIComponent(slug)}`, {
      credentials: 'same-origin'
    })
    if (!res.ok) return null
    const data = (await res.json()) as PublicCatalogItemDto
    return data?.slug === slug ? data : null
  } catch {
    return null
  }
}

// Só o 404 diz que o link deixou de valer; 429, 5xx e rede são passageiros.
async function isLinkGone(code: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/reseller-catalogs/${code}`, {
      credentials: 'same-origin'
    })
    return res.status === 404
  } catch {
    return false
  }
}

const NOTHING_RESOLVED: Record<string, Resolved> = {}

// Nome, foto e preço vêm do catálogo público a cada visita; o carrinho guarda
// só slug e quantidade. O preço é informativo: o valor final é confirmado no
// pedido, calculado pelo servidor.
export function CartView({
  variant = 'page'
}: {
  variant?: 'page' | 'drawer'
}) {
  const t = useTranslations('Cart')
  const tp = useTranslations('Promotion')
  const { items, ready, setQty, remove, coupon, setCoupon } = useCart()
  const { code, href } = useCatalogScope()
  const tc = useTranslations('Catalog')
  const [goneCode, setGoneCode] = useState<string | null>(null)
  useEffect(() => {
    if (!code) return
    let alive = true
    isLinkGone(code).then((gone) => {
      if (alive && gone) setGoneCode(code)
    })
    return () => {
      alive = false
    }
  }, [code])
  // Peças resolvidas valem só para o escopo em que foram buscadas.
  const [cache, setCache] = useState<{
    code: string | null
    items: Record<string, Resolved>
  }>({ code, items: {} })
  const catalog = cache.code === code ? cache.items : NOTHING_RESOLVED
  // Pedido feito ou aviso de peças removidas: o checkout continua montado
  // mesmo com o carrinho vazio.
  const [outcome, setOutcome] = useState<'placed' | 'notice' | null>(null)
  // motivo (kind) de um cupom que o servidor recusou e foi descartado
  const [droppedKind, setDroppedKind] = useState<string | null>(null)
  const { quote, loading: quoting, failed } = useCartQuote(items, coupon, ready)
  const couponHint =
    quote && coupon && quote.forCoupon === coupon
      ? quote.hints.find(
          (hint) =>
            (hint.kind.startsWith('COUPON_') ||
              hint.kind === 'MISSING_TOTAL' ||
              hint.kind === 'MISSING_ITEMS') &&
            (hint.code ?? coupon).toUpperCase() === coupon
        )
      : undefined

  // Cupom que o servidor diz que não vale mais sai do navegador; a mensagem fica.
  // Exceção: COUPON_UNKNOWN sem sessão pode ser cupom exclusivo (o servidor não
  // distingue de código inexistente): o cupom fica guardado e o aviso manda
  // entrar na conta. Só descarta com a sessão confirmada.
  const { status } = useSession()
  const anonUnknown =
    couponHint?.kind === 'COUPON_UNKNOWN' && status !== 'authenticated'
  useEffect(() => {
    if (couponHint && isCouponDead(couponHint.kind) && !anonUnknown) {
      setDroppedKind(couponHint.kind)
      setCoupon(null)
    }
  }, [couponHint, anonUnknown, setCoupon])

  // relógio das promoções: promoção vencida com a página aberta sai da estimativa
  const now = usePromotionNow(
    items.map((item) => catalog[item.slug]?.promotion?.endsAt)
  )

  const slugKey = items.map((item) => item.slug).join(',')
  useEffect(() => {
    const missing = items
      .map((item) => item.slug)
      .filter((slug) => !(slug in catalog))
    if (missing.length === 0) return
    let alive = true
    for (const slug of missing) {
      fetchItem(slug, code).then((found) => {
        if (!alive) return
        setCache((prev) => ({
          code,
          items: {
            ...(prev.code === code ? prev.items : {}),
            [slug]: found
          }
        }))
      })
    }
    return () => {
      alive = false
    }
  }, [slugKey, code])

  if (!ready) {
    return (
      <Wrapper variant={variant}>
        <p role="status" className="min-h-40 text-muted">
          {t('loading')}
        </p>
      </Wrapper>
    )
  }

  // O carrinho fica guardado: a revendedora pode reativar o link.
  if (code && goneCode === code && !outcome) {
    return (
      <Wrapper variant={variant}>
        <p role="status" className="max-w-prose text-lg font-semibold">
          {tc('unavailable')}
        </p>
      </Wrapper>
    )
  }

  if (items.length === 0 && !outcome) {
    return (
      <Wrapper variant={variant}>
        <div className="flex flex-col items-start gap-4">
          <h2 className="text-2xl font-semibold">{t('emptyTitle')}</h2>
          <p className="max-w-prose">{t('emptyText')}</p>
          <ScopedButton href="/catalogo" size="lg">
            {t('toCatalog')}
          </ScopedButton>
        </div>
      </Wrapper>
    )
  }

  const hasPromo = items.some((item) =>
    isPromotionLive(catalog[item.slug]?.promotion, now)
  )
  // Estimativa só quando todas as peças resolveram.
  const allResolved = items.every((item) => catalog[item.slug])
  const estimate = allResolved
    ? items.reduce((sum, item) => {
        const found = catalog[item.slug]
        return (
          sum +
          (found
            ? priceLines(found.price, found.promotion, item.quantity, now).total
            : 0)
        )
      }, 0)
    : null

  return (
    <Wrapper variant={variant}>
      {items.length === 0 && outcome === 'notice' && (
        <div className="mb-6 flex flex-col items-start gap-4">
          <h2 className="text-2xl font-semibold">{t('emptyTitle')}</h2>
          <ScopedButton href="/catalogo" size="lg">
            {t('toCatalog')}
          </ScopedButton>
        </div>
      )}
      <ul className="flex flex-col gap-4">
        {items.map((item) => {
          const found = catalog[item.slug]
          const pending = !(item.slug in catalog)
          const name = found?.name ?? t('unavailable')
          const image = found?.images[0]
          const quoteLine = quote ? sumQuoteLines(quote.lines, item.slug) : null
          return (
            <li
              key={item.slug}
              className="flex gap-4 rounded-lg border border-border p-3 sm:p-4"
            >
              <ProductPhoto
                image={image}
                fallbackAlt={name}
                sizes="(min-width: 640px) 84px, 60px"
                className="w-15 shrink-0 rounded-md sm:w-21"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {pending ? (
                  <p className="text-muted">{t('loading')}</p>
                ) : found ? (
                  <>
                    <Link
                      href={href(`/catalogo/${encodeURIComponent(found.slug)}`)}
                      className="font-semibold leading-snug hover:underline"
                    >
                      {found.name}
                    </Link>
                    {isPromotionLive(found.promotion, now) ? (
                      <PriceLines
                        price={found.price}
                        promotion={found.promotion}
                        quantity={item.quantity}
                        now={now}
                      />
                    ) : (
                      <p className="text-primary">
                        {t('unitPrice', { price: formatPrice(found.price) })}
                      </p>
                    )}
                    {quoteLine && Number(quoteLine.discount) > 0 && (
                      <p
                        className={cn(
                          'text-sm font-medium text-primary transition-opacity',
                          quoting && 'opacity-50'
                        )}
                      >
                        {t('lineTotal', {
                          price: formatPrice(quoteLine.lineTotal)
                        })}{' '}
                        <span className="font-normal text-muted">
                          (
                          {t('lineDiscount', {
                            price: formatPrice(quoteLine.discount)
                          })}
                          )
                        </span>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="font-semibold">{t('unavailable')}</p>
                    <p className="text-sm text-muted">{t('unavailableHint')}</p>
                  </>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  {found && (
                    <QuantityStepper
                      value={item.quantity}
                      onChange={(next) => setQty(item.slug, next)}
                      groupLabel={t('quantity', { name })}
                      decreaseLabel={t('decrease', { name })}
                      increaseLabel={t('increase', { name })}
                    />
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('removeItem', { name })}
                    onClick={() => remove(item.slug)}
                  >
                    {t('remove')}
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div
        className={
          variant === 'drawer'
            ? 'sticky bottom-0 -mx-4 mt-6 border-t border-border bg-background px-4 pb-1 pt-4 sm:-mx-6 sm:px-6'
            : undefined
        }
      >
        {items.length > 0 && (
          <div className="flex flex-col gap-3">
            <CouponField
              coupon={coupon}
              hintKind={
                anonUnknown
                  ? 'COUPON_UNKNOWN_ANON'
                  : (couponHint?.kind ?? droppedKind)
              }
              inactive={
                anonUnknown ||
                (!!couponHint && isCouponInactive(couponHint.kind))
              }
              hintFallback={couponHint?.message}
              onApply={(code) => {
                setDroppedKind(null)
                setCoupon(code)
              }}
              onRemove={() => {
                setDroppedKind(null)
                setCoupon(null)
              }}
            />
            {quote ? (
              <DiscountSummary quote={quote} loading={quoting} />
            ) : (
              estimate !== null && (
                <p className="text-lg font-medium">
                  {t('estimate', { price: formatPrice(estimate.toFixed(2)) })}
                </p>
              )
            )}
            <p className="text-sm text-muted">
              {failed
                ? t('stale')
                : hasPromo
                  ? tp('finalNotice')
                  : t('finalNote')}
            </p>
          </div>
        )}
        <div className="mt-4">
          <CheckoutButton onOutcome={setOutcome} />
        </div>
      </div>
    </Wrapper>
  )
}

function Wrapper({
  children,
  variant
}: {
  children: React.ReactNode
  variant: 'page' | 'drawer'
}) {
  // Na gaveta, o próprio painel já dá o espaçamento e a largura.
  if (variant === 'drawer') return <div>{children}</div>
  return (
    <Section>
      <Container className="max-w-3xl">{children}</Container>
    </Section>
  )
}
