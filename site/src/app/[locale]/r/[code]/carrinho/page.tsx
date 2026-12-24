import { setRequestLocale } from 'next-intl/server'
import { CatalogUnavailable } from '@/components/catalog/CatalogUnavailable'
import { isCatalogCode } from '@/lib/catalog-scope'
import CartPage from '../../../carrinho/page'

// Mesmo noindex e título do carrinho geral.
export { generateMetadata } from '../../../carrinho/page'

type Props = { params: Promise<{ locale: string; code: string }> }

export default async function ResellerCartPage({ params }: Props) {
  const { locale, code } = await params
  setRequestLocale(locale)
  // Link cortado ou alterado não pode cair no carrinho geral (nem no de um link
  // anterior da aba) e virar pedido para outra pessoa.
  if (!isCatalogCode(code)) return <CatalogUnavailable />
  // O escopo (chaves, peças e pedido) vem do caminho, pelo CatalogScopeProvider.
  return CartPage({ params })
}
