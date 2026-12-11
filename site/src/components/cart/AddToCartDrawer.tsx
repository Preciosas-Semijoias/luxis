'use client'

import { useTranslations } from 'next-intl'
import { type ReactNode, useState } from 'react'
import type { PublicCatalogItemDto } from '@/api/model'
import { addItem, CART_MAX_QUANTITY } from '@/lib/cart'
import { isPromotionLive } from '@/lib/promotion'
import { formatPrice } from '../../app/_lib/price'
import { FormMessage } from '../account/fields'
import { Button } from '../ui/Button'
import { ProductPhoto } from '../ui/ProductPhoto'
import { Drawer } from '../ui/Drawer'
import { useCart } from './CartProvider'
import { usePromotionNow } from '@/lib/use-promotion-now'
import { PriceLines } from './PriceLines'
import { QuantityStepper } from './QuantityStepper'

export type CartProduct = Pick<
  PublicCatalogItemDto,
  'slug' | 'name' | 'price' | 'images'
> &
  Partial<Pick<PublicCatalogItemDto, 'promotion'>>

// Gaveta "Adicionar ao carrinho": foto, nome, preço e quantidade. Peça já no
// carrinho começa na quantidade atual e o botão vira "Atualizar quantidade".
//
// `options` é o encaixe para opções futuras da peça (tamanho, cor...). Hoje as
// peças não têm variações, então nada é passado e nada é inventado.
type Props = {
  product: CartProduct
  onClose: () => void
  onViewCart: () => void
  options?: ReactNode
}

export function AddToCartDrawer(props: Props) {
  // A quantidade inicial depende do carrinho já lido do navegador.
  const { ready } = useCart()
  return ready ? <Panel {...props} /> : null
}

function Panel({ product, onClose, onViewCart, options }: Props) {
  const t = useTranslations('Product.addToCart')
  const tp = useTranslations('Promotion')
  const { items, add, setQty } = useCart()
  const existing = items.find((item) => item.slug === product.slug)
  const [startedInCart] = useState(Boolean(existing))
  const [quantity, setQuantity] = useState(existing?.quantity ?? 1)
  const [done, setDone] = useState<'added' | 'updated' | null>(null)
  const [full, setFull] = useState(false)
  const image = product.images[0]
  const now = usePromotionNow([product.promotion?.endsAt])

  const confirm = () => {
    if (existing) {
      setQty(product.slug, quantity)
      setFull(false)
      return setDone('updated')
    }
    // 21º item distinto: addItem devolve o carrinho igual.
    if (addItem(items, product.slug, quantity) === items) return setFull(true)
    setFull(false)
    add(product.slug, quantity)
    setDone('added')
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={startedInCart ? t('drawerTitleUpdate') : t('drawerTitle')}
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <ProductPhoto
            image={image}
            fallbackAlt={product.name}
            sizes="72px"
            className="aspect-[3/4] w-18 shrink-0 rounded-md"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-semibold leading-snug">{product.name}</p>
            {isPromotionLive(product.promotion, now) ? (
              <p className="text-lg font-medium text-primary">
                <s className="mr-2 text-sm font-normal text-muted">
                  {formatPrice(product.price)}
                </s>
                {formatPrice(product.promotion.price)}
              </p>
            ) : (
              <p className="text-lg font-medium text-primary">
                {formatPrice(product.price)}
              </p>
            )}
          </div>
        </div>

        {done ? (
          <div className="flex flex-col gap-3">
            <p role="status" className="font-medium text-primary">
              {done === 'added' ? t('addedTitle') : t('updatedTitle')}
            </p>
            <Button size="lg" onClick={onViewCart}>
              {t('viewCart')}
            </Button>
            <Button size="lg" variant="secondary" onClick={onClose}>
              {t('continue')}
            </Button>
          </div>
        ) : (
          <>
            {/* Encaixe de opções da peça (tamanho, cor...): vazio enquanto não existirem. */}
            {options}

            <div className="flex flex-col gap-2">
              <p className="font-medium">{t('quantity')}</p>
              <QuantityStepper
                value={quantity}
                onChange={setQuantity}
                groupLabel={t('quantity')}
                decreaseLabel={t('decrease')}
                increaseLabel={t('increase')}
              />
              {quantity >= CART_MAX_QUANTITY && (
                <p className="text-sm text-muted">{t('maxQuantity')}</p>
              )}
              {existing && (
                <p className="text-sm text-muted">{t('inCartHint')}</p>
              )}
              <PriceLines
                price={product.price}
                promotion={product.promotion}
                quantity={quantity}
                now={now}
              />
              {isPromotionLive(product.promotion, now) && (
                <p className="text-xs text-muted">{tp('finalNotice')}</p>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <Button size="lg" onClick={confirm}>
                {existing ? t('update') : t('cta')}
              </Button>
              {full && <FormMessage tone="error">{t('full')}</FormMessage>}
            </div>
          </>
        )}
      </div>
    </Drawer>
  )
}
