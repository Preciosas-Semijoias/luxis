'use client'

import Image from 'next/image'
import Link from 'next/link'
import type { PublicCatalogItemDto } from '@/api/model'
import { ProductPhoto } from '@/components/ui/ProductPhoto'
import { photoObjectPosition } from '@/lib/photo'
import { CardAddButton } from '../cart/CardAddButton'
import { FavoriteButton } from '../favorites/FavoriteButton'
import { useCatalogScope } from '../scope/CatalogScopeProvider'
import { PromoPrice } from './PromoPrice'

// Cartão da listagem: foto, nome e preço levam à peça (link); o botão de
// adicionar (abre a gaveta de quantidade) fica no canto inferior, fora do
// link: nunca um <button> dentro de <a>. Prazo e "restam" só na página da peça.
export function ProductCard({
  item,
  priority = false
}: {
  item: PublicCatalogItemDto
  priority?: boolean
}) {
  const [image, hoverImage] = item.images
  const scope = useCatalogScope()
  const href = scope.href(`/catalogo/${encodeURIComponent(item.slug)}`)
  const sizes = '(min-width: 1024px) 25vw, 50vw'

  return (
    <li className="group relative transition-transform duration-200 hover:scale-102">
      <Link href={href} className="flex flex-1 flex-col">
        <ProductPhoto
          image={image}
          fallbackAlt={item.name}
          sizes={sizes}
          priority={priority}
          className="w-full"
          imageClassName={`transition-opacity duration-300 ${
            hoverImage ? 'group-hover:opacity-0' : ''
          }`}
        >
          {image && hoverImage && (
            <Image
              src={hoverImage.url}
              alt=""
              aria-hidden
              fill
              sizes={sizes}
              className="object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              style={{ objectPosition: photoObjectPosition(hoverImage) }}
            />
          )}
        </ProductPhoto>
        <div className="p-3 pb-2">
          <div>
            <p className="line-clamp-2 font-light leading-snug group-hover:text-primary-hover group-hover:underline">
              {item.name}
            </p>
            {/* Só a linha do preço reserva espaço para o botão; o nome usa a largura toda. */}
            <div className="pr-11">
              <PromoPrice price={item.price} promotion={item.promotion} />
            </div>
          </div>
        </div>
      </Link>
      {/* Coração no canto da foto, fora do link (nunca <button> dentro de <a>). */}
      <FavoriteButton
        slug={item.slug}
        name={item.name}
        className="absolute right-0 top-0"
      />
      <CardAddButton product={item} className="absolute bottom-0 right-0" />
    </li>
  )
}
