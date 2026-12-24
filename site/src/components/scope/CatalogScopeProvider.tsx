'use client'

import { usePathname } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import {
  CATALOG_SCOPE_KEY,
  codeFromPath,
  isCatalogCode,
  isLinkPath,
  scopedHref
} from '@/lib/catalog-scope'

type CatalogScope = {
  code: string | null
  // false enquanto a sessão não foi lida (fora de /r/, antes de montar).
  ready: boolean
  // Caminho sob /r/ sem código válido: sem carrinho e sem catálogo.
  invalidLink: boolean
  href: (to: string) => string
}

const CatalogScopeContext = createContext<CatalogScope>({
  code: null,
  ready: true,
  invalidLink: false,
  href: (to) => to
})

function readSession(): string | null {
  try {
    const value = window.sessionStorage.getItem(CATALOG_SCOPE_KEY)
    return isCatalogCode(value) ? value : null
  } catch {
    // Armazenamento bloqueado: fora de /r/ o site é o geral.
    return null
  }
}

function writeSession(code: string) {
  try {
    window.sessionStorage.setItem(CATALOG_SCOPE_KEY, code)
  } catch {
    // Armazenamento bloqueado: o escopo vale só enquanto estiver em /r/.
  }
}

export function CatalogScopeProvider({ children }: { children: ReactNode }) {
  // Dentro de /r/ o caminho manda, também no servidor.
  const pathname = usePathname() ?? ''
  const fromPath = codeFromPath(pathname)
  const invalidLink = fromPath === null && isLinkPath(pathname)
  const [stored, setStored] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    if (fromPath) writeSession(fromPath)
    setStored(fromPath ?? readSession())
    setMounted(true)
  }, [fromPath])

  // Link quebrado não herda o código guardado, e o carrinho nunca fica pronto.
  const code = invalidLink ? null : (fromPath ?? stored)
  const ready = !invalidLink && (fromPath !== null || mounted)
  // Esconde o que é só do site geral (globals.css). Antes de saber o escopo,
  // não desfaz o que o script do <head> marcou.
  useEffect(() => {
    if (!ready && !invalidLink) return
    document.documentElement.toggleAttribute(
      'data-catalog-scope',
      invalidLink || code !== null
    )
  }, [code, ready, invalidLink])

  const href = useCallback((to: string) => scopedHref(code, to), [code])
  const value = useMemo(
    () => ({ code, ready, invalidLink, href }),
    [code, ready, invalidLink, href]
  )

  return (
    <CatalogScopeContext.Provider value={value}>
      {children}
    </CatalogScopeContext.Provider>
  )
}

export const useCatalogScope = () => useContext(CatalogScopeContext)
