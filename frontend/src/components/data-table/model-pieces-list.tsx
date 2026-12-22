'use client'

import { Fragment, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { groupByModel, uniformPrice } from '@/lib/group-by-model'
import { ModelThumb } from '@/components/models/model-thumb'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'
import { DetailList, DetailListItem } from './detail-panel'

export type ModelPiece = {
  id: string
  modelId?: string | null
  modelName: string
  serial: string
  price: number
  /** Foto do modelo (`null` = sem foto); ausente = lista sem fotos. */
  photoUrl?: string | null
  /** Extra da peça (ex.: status). Com ele, cada peça tem a própria linha. */
  detail?: ReactNode
  onClick?: () => void
}

/**
 * Peças de um registro, uma linha por modelo com quantidade e soma. Preço igual
 * vira "R$ X cada"; preço diferente aparece no fim da linha de cada peça.
 */
export function ModelPiecesList({ pieces }: { pieces: ModelPiece[] }) {
  const t = useTranslations('ModelPieces')
  const { currency } = useFormatters()

  return (
    <DetailList>
      {groupByModel(pieces).map(({ key, items }) => {
        const [first] = items
        const photo = first.photoUrl !== undefined && (
          <ModelThumb src={first.photoUrl} className="size-10" />
        )
        if (items.length === 1) {
          return (
            <DetailListItem
              key={key}
              leading={photo}
              title={first.modelName}
              subtitle={
                <>
                  <span className="font-mono">{first.serial}</span>
                  {first.detail}
                </>
              }
              onClick={first.onClick}
              quantity={1}
              value={currency(first.price)}
            />
          )
        }

        const each = uniformPrice(items)
        const perPiece =
          each === null || items.some((i) => i.detail || i.onClick)
        const eachLabel =
          each === null ? null : t('each', { price: currency(each) })
        return (
          <li key={key} className="py-2.5">
            <div className="flex items-start gap-3">
              {photo}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {first.modelName}
                </div>
                {eachLabel && (
                  <div className="text-muted-foreground tabular mt-0.5 text-xs">
                    {eachLabel}
                  </div>
                )}
              </div>
              <span className="text-muted-foreground pt-0.5 text-xs tabular">
                ×{items.length}
              </span>
              <span className="min-w-16 text-right text-sm font-medium tabular">
                {currency(items.reduce((sum, i) => sum + i.price, 0))}
              </span>
            </div>
            {perPiece ? (
              <ul className="mt-1 border-l pl-3">
                {items.map((item) => (
                  <PieceRow
                    key={item.id}
                    piece={item}
                    price={each === null ? currency(item.price) : undefined}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground mt-1 font-mono text-xs break-words">
                {items.map((item, index) => (
                  <Fragment key={item.id}>
                    {index > 0 && ' · '}
                    <span className="whitespace-nowrap">{item.serial}</span>
                  </Fragment>
                ))}
              </p>
            )}
          </li>
        )
      })}
    </DetailList>
  )
}

function PieceRow({ piece, price }: { piece: ModelPiece; price?: string }) {
  const Comp = piece.onClick ? 'button' : 'div'
  return (
    <li>
      <Comp
        type={piece.onClick ? 'button' : undefined}
        onClick={piece.onClick}
        className={cn(
          'text-muted-foreground flex w-full items-center gap-2 py-1 text-left text-xs',
          piece.onClick &&
            'hover:bg-muted/50 -mx-1.5 rounded-md px-1.5 max-md:min-h-11'
        )}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <span className="font-mono">{piece.serial}</span>
          {piece.detail}
        </span>
        {price && (
          <>
            <span aria-hidden className="divider-dashed min-w-4 flex-1" />
            <span className="text-foreground shrink-0 tabular">{price}</span>
          </>
        )}
      </Comp>
    </li>
  )
}
