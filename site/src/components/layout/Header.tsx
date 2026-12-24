'use client'

import { useTranslations } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { brand } from '@/config/brand'
import { cn } from '../ui/cn'
import { Container } from '../ui/Container'
import { CartLink } from '../cart/CartLink'
import { FavoritesLink } from '../favorites/FavoritesLink'
import { useCatalogScope } from '../scope/CatalogScopeProvider'
import { AccountNavLink } from './AccountNavLink'
import { navItems } from './navItems'

const FOCUSABLE = 'a[href], button:not([disabled])'

const linkClasses = (active: boolean) =>
  cn(
    'inline-flex min-h-11 items-center rounded-md px-3 text-base font-medium transition-colors hover:bg-secondary/60',
    active
      ? 'text-primary underline decoration-accent-strong decoration-2 underline-offset-8'
      : 'text-text'
  )

export function Header() {
  const t = useTranslations()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const drawerId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)

  const { code, invalidLink, href: scoped } = useCatalogScope()
  const items = invalidLink
    ? navItems.filter((item) => item.href !== '/catalogo')
    : navItems

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/'
    // No link, o catálogo é a raiz `/r/<código>`, que também contém o carrinho.
    if (code && href === '/catalogo') {
      const base = scoped(href)
      return (
        pathname === base ||
        (pathname.startsWith(`${base}/`) && pathname !== scoped('/carrinho'))
      )
    }
    return pathname.startsWith(scoped(href))
  }

  const close = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) buttonRef.current?.focus()
  }

  // Fecha ao navegar (sem roubar o foco da pagina nova).
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Aberto: trava a rolagem do fundo e leva o foco para dentro da gaveta.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    drawerRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  const onDrawerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'Tab') return
    // Foco preso: Tab/Shift+Tab circulam so entre os controles da gaveta.
    const items = Array.from(
      drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []
    )
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (
      event.shiftKey &&
      (active === first || !drawerRef.current?.contains(active))
    ) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <Container className="flex h-16 items-center justify-between gap-4">
          <Link
            href={scoped('/')}
            aria-label={t('Header.homeLabel')}
            className="inline-flex min-h-11 items-center gap-3 rounded-md"
          >
            <Image
              src="/brand/avatar.webp"
              alt=""
              width={40}
              height={40}
              className="size-10 rounded-full"
            />
            <span className="font-heading text-xl font-semibold text-primary sm:text-2xl">
              {brand.name}
            </span>
          </Link>

          <nav aria-label={t('Nav.label')} className="hidden md:block">
            <ul className="flex items-center gap-1">
              {items.map((item) => (
                <li key={item.key}>
                  <Link
                    href={scoped(item.href)}
                    aria-current={isActive(item.href) ? 'page' : undefined}
                    className={linkClasses(isActive(item.href))}
                  >
                    {t(`Nav.${item.key}`)}
                  </Link>
                </li>
              ))}
              <li>
                <AccountNavLink className={linkClasses(false)} />
              </li>
              <li>
                <FavoritesLink
                  className={cn(linkClasses(isActive('/favoritos')), 'gap-0')}
                />
              </li>
              {!invalidLink && (
                <li>
                  <CartLink
                    className={cn(linkClasses(isActive('/carrinho')), 'gap-0')}
                  />
                </li>
              )}
            </ul>
          </nav>

          {/* Celular: o carrinho fica fora da gaveta para a contagem estar sempre visível. */}
          <div className="ml-auto flex items-center gap-1 md:hidden">
            <FavoritesLink className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-text hover:bg-secondary/60" />
            {!invalidLink && (
              <CartLink className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-text hover:bg-secondary/60" />
            )}
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={open}
              aria-controls={drawerId}
              aria-label={open ? t('Header.closeMenu') : t('Header.openMenu')}
              onClick={() => (open ? close() : setOpen(true))}
              className="inline-flex size-11 items-center justify-center rounded-md text-text hover:bg-secondary/60"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                {open ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </Container>
      </header>

      {/* Gaveta mobile: sempre no DOM (aria-controls valido), `hidden` quando
          fechada. Fora do <header>: o backdrop-blur dele viraria o bloco de
          referência dos filhos `fixed`. */}
      <div hidden={!open} className="md:hidden">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => close()}
          className="fixed inset-0 top-16 z-40 cursor-default bg-text/40"
        />
        <div
          id={drawerId}
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('Header.menuTitle')}
          onKeyDown={onDrawerKeyDown}
          className="fixed bottom-0 right-0 top-16 z-50 w-[min(20rem,85vw)] overflow-y-auto bg-background p-4 shadow-drawer"
        >
          <nav aria-label={t('Nav.label')}>
            <ul className="flex flex-col gap-1">
              {items.map((item) => (
                <li key={item.key}>
                  <Link
                    href={scoped(item.href)}
                    aria-current={isActive(item.href) ? 'page' : undefined}
                    className={cn(
                      linkClasses(isActive(item.href)),
                      'w-full text-lg'
                    )}
                  >
                    {t(`Nav.${item.key}`)}
                  </Link>
                </li>
              ))}
              <li>
                <AccountNavLink
                  className={cn(linkClasses(false), 'w-full text-lg')}
                />
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </>
  )
}
