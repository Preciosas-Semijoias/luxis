'use client'

import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Heart,
  ImageOff,
  Pencil,
  ShoppingCartPlus,
  Star
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FavoritesCount } from '@/components/favorites/favorites-count'
import { Button } from '@/components/ui/button'
import {
  formatSitePrice,
  neighborInGroup,
  type PreviewItem
} from '@/lib/catalog-preview'
import { photoObjectPosition } from '@/lib/photo'
import { cn } from '@/lib/utils'
import { DEVICE_COLUMNS, type Device } from './site-chrome'

/** Ações de curadoria compartilhadas pelas abas do preview. */
export type PreviewActions = {
  /** Mostra os controles de edição sob cada peça. */
  showControls: boolean
  /** Move `id` para antes/depois de `targetId` (mesmo grupo). */
  onMove: (id: string, targetId: string, placement: 'before' | 'after') => void
  onToggleFeatured: (item: PreviewItem) => void
  onEdit: (item: PreviewItem) => void
  /** Abre a peça na aba "Peça". */
  onOpen: (item: PreviewItem) => void
}

/** Foto da peça como o site mostra: 3:4 com o ponto de foco, ou o espaço vazio sem foto. */
export function PieceImage({
  item,
  className
}: {
  item: PreviewItem
  className?: string
  /** Mantido por compatibilidade: a imagem é a original, o recorte é CSS. */
  width?: number
}) {
  const t = useTranslations('CatalogPage')
  const image = item.images[0]
  return (
    <div
      className={cn(
        'bg-site-secondary/50 relative aspect-[3/4] w-full overflow-hidden',
        className
      )}
    >
      {image ? (
        <img
          src={image.url}
          alt={image.alt || item.name}
          loading="lazy"
          decoding="async"
          style={{ objectPosition: photoObjectPosition(image) }}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span
          role="img"
          aria-label={t('noPhoto')}
          className="text-site-muted absolute inset-0 flex items-center justify-center"
        >
          <ImageOff className="size-6" aria-hidden="true" />
        </span>
      )}
    </div>
  )
}

/**
 * Preço como o `PromoPrice` do site (cartão): com promoção vigente, base riscado
 * e promocional dentro de um `@container` (a fonte encolhe e, se não couber, o
 * riscado some). Sem promoção, só o preço normal.
 */
export function PreviewPrice({
  price,
  promotionPrice
}: {
  price: string
  promotionPrice?: string | null
}) {
  if (!promotionPrice) {
    return (
      <p className="text-site-primary mt-auto text-lg font-medium">
        {formatSitePrice(price)}
      </p>
    )
  }
  return (
    <div className="@container">
      <div className="flex items-center gap-2 whitespace-nowrap @max-[10rem]:gap-1">
        <span className="text-site-muted text-sm @max-[13rem]:text-xs @max-[10rem]:text-[0.625rem] @max-[6.5rem]:hidden">
          <s>{formatSitePrice(price)}</s>
        </span>
        <p className="text-site-primary text-lg font-semibold @max-[13rem]:text-base @max-[10rem]:text-sm">
          {formatSitePrice(promotionPrice)}
        </p>
      </div>
    </div>
  )
}

/**
 * Cartão do previewer com a mesma estrutura do `ProductCard` do site: foto 3:4,
 * nome (até 2 linhas), preço (a linha do preço reserva o espaço do carrinho),
 * carrinho no canto inferior direito e coração inativo no superior direito.
 * Carrinho e coração são só visuais (`span`): nunca um botão dentro de botão.
 */
export function PieceCard({
  item,
  onOpen
}: {
  item: PreviewItem
  onOpen: () => void
}) {
  const t = useTranslations('CatalogPage.card')
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('open', { name: item.name })}
        className="flex w-full flex-col text-left"
      >
        <PieceImage item={item} />
        <span className="block p-3 pb-2">
          <span className="text-site-text line-clamp-2 block leading-snug font-light">
            {item.name}
          </span>
          <span className="block pr-11">
            <PreviewPrice
              price={item.price}
              promotionPrice={item.promotionPrice}
            />
          </span>
        </span>
      </button>
      {item.favorites && (
        <FavoritesCount
          source={item}
          className="bg-site-surface/80 text-site-primary pointer-events-auto absolute top-2 left-2 rounded-full px-2 py-1 text-xs font-medium"
        />
      )}
      <span
        role="img"
        aria-disabled="true"
        aria-label={t('favoriteInactive')}
        className="bg-site-surface/80 text-site-primary pointer-events-none absolute top-2 right-2 flex min-h-11 min-w-11 items-center justify-center rounded-full"
      >
        <Heart className="size-5" aria-hidden="true" />
      </span>
      <span
        aria-hidden="true"
        className="text-site-primary pointer-events-none absolute right-0 bottom-0 flex min-h-11 min-w-11 items-center justify-center rounded-md"
      >
        <ShoppingCartPlus className="size-5" />
      </span>
    </div>
  )
}

type PieceGridProps = {
  items: PreviewItem[]
  device: Device
  actions: PreviewActions
  /** Lista inteira na ordem do site, para achar o vizinho (ex.: além da página). */
  orderList?: PreviewItem[]
  label: string
  /** Peças que o site não mostraria neste momento (esmaecidas). */
  dimmed?: boolean
}

/**
 * Grade de cartões idêntica à do site (foto 3:4, nome, preço, carrinho e coração) com os
 * controles de curadoria por baixo: antes/depois, destaque e editar. Também
 * aceita arrastar e soltar (API nativa do HTML5); os botões servem ao teclado.
 */
export function PieceGrid({
  items,
  device,
  actions,
  orderList,
  label,
  dimmed
}: PieceGridProps) {
  const t = useTranslations('CatalogPage.card')
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const order = orderList ?? items

  const dragged = dragging ? order.find((i) => i.id === dragging) : undefined
  const sameGroup = (target: PreviewItem) =>
    !!dragged &&
    dragged.id !== target.id &&
    dragged.featured === target.featured

  const drop = (target: PreviewItem) => {
    if (dragged && sameGroup(target)) {
      const from = order.findIndex((i) => i.id === dragged.id)
      const to = order.findIndex((i) => i.id === target.id)
      actions.onMove(dragged.id, target.id, from < to ? 'after' : 'before')
    }
    setDragging(null)
    setOver(null)
  }

  return (
    <ul
      aria-label={label}
      data-columns={DEVICE_COLUMNS[device]}
      className={cn(
        'grid gap-4',
        device === 'mobile' ? 'grid-cols-2' : 'grid-cols-4'
      )}
    >
      {items.map((item) => {
        const previous = neighborInGroup(order, item.id, 'previous')
        const next = neighborInGroup(order, item.id, 'next')
        return (
          <li
            key={item.id}
            draggable={actions.showControls}
            onDragStart={(event) => {
              setDragging(item.id)
              event.dataTransfer?.setData('text/plain', item.id)
            }}
            onDragOver={(event) => {
              if (sameGroup(item)) {
                event.preventDefault()
                setOver(item.id)
              }
            }}
            onDragLeave={() => setOver((c) => (c === item.id ? null : c))}
            onDrop={(event) => {
              event.preventDefault()
              drop(item)
            }}
            onDragEnd={() => {
              setDragging(null)
              setOver(null)
            }}
            className={cn(
              'flex flex-col gap-1.5',
              dragging === item.id && 'opacity-40',
              dimmed && 'opacity-70',
              over === item.id &&
                'outline-site-accent-strong rounded-[1.25rem] outline-2 outline-dashed'
            )}
          >
            <PieceCard item={item} onOpen={() => actions.onOpen(item)} />
            {actions.showControls && (
              <div
                role="group"
                aria-label={t('controls', { name: item.name })}
                className="flex flex-wrap items-center justify-center gap-1"
              >
                <GripVertical
                  className="text-muted-foreground size-4 cursor-grab"
                  aria-hidden="true"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-10"
                  disabled={!previous}
                  aria-label={t('before', { name: item.name })}
                  title={t('beforeShort')}
                  onClick={() =>
                    previous && actions.onMove(item.id, previous, 'before')
                  }
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-10"
                  disabled={!next}
                  aria-label={t('after', { name: item.name })}
                  title={t('afterShort')}
                  onClick={() => next && actions.onMove(item.id, next, 'after')}
                >
                  <ChevronRight className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={item.featured ? 'default' : 'outline'}
                  className="size-10"
                  aria-pressed={item.featured}
                  aria-label={t(item.featured ? 'unfeature' : 'feature', {
                    name: item.name
                  })}
                  title={t(item.featured ? 'unfeatureShort' : 'featureShort')}
                  onClick={() => actions.onToggleFeatured(item)}
                >
                  <Star
                    className={cn('size-4', item.featured && 'fill-current')}
                  />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-10"
                  aria-label={t('edit', { name: item.name })}
                  title={t('editShort')}
                  onClick={() => actions.onEdit(item)}
                >
                  <Pencil className="size-4" />
                </Button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
