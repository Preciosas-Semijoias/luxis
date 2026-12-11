'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

export type Device = 'mobile' | 'desktop'

/** Largura da moldura de cada aparelho (px). */
/** Borda da moldura do celular (10 px de cada lado): a tela de dentro fica com os 390 px do site. */
const MOBILE_BORDER = 20

export const DEVICE_WIDTH: Record<Device, number> = {
  mobile: 390,
  desktop: 1024
}

/** Colunas da grade do site em cada aparelho (2 no celular, 4 no computador). */
export const DEVICE_COLUMNS: Record<Device, number> = {
  mobile: 2,
  desktop: 4
}

/**
 * Moldura de aparelho que ocupa TODA a altura disponível: o cabeçalho do site
 * fica fixo no topo da "tela" e só o conteúdo rola por dentro (como num
 * telefone de verdade). As colunas da grade vêm do aparelho (e não da janela).
 * O computador (1024 px) é escalado para caber na largura, sem rolar na
 * horizontal; o celular fica centralizado e nunca passa da largura da área.
 */
export function DeviceFrame({
  device,
  label,
  children
}: {
  device: Device
  label: string
  children: ReactNode
}) {
  const t = useTranslations('CatalogPage.site')
  const isMobile = device === 'mobile'
  const width = DEVICE_WIDTH[device]
  const holder = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const measure = () => setAvailable(el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const scale = !isMobile && available > 0 ? Math.min(1, available / width) : 1

  const frame = (
    <section
      aria-label={label}
      data-device={device}
      data-width={width}
      data-scale={scale}
      style={
        isMobile
          ? { width: width + MOBILE_BORDER, maxWidth: '100%' }
          : {
              width,
              height: `${100 / scale}%`,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left'
            }
      }
      className={cn(
        'bg-site-background text-site-text flex min-h-0 flex-col overflow-hidden font-sans',
        isMobile
          ? 'rounded-[2rem] border-[10px] border-neutral-800 shadow-xl'
          : 'border-site-border-strong/40 absolute top-0 left-0 rounded-lg border shadow-xl'
      )}
    >
      {!isMobile && (
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center gap-1.5 border-b border-neutral-300 bg-neutral-200 px-3 py-2"
        >
          <span className="size-2.5 rounded-full bg-neutral-400" />
          <span className="size-2.5 rounded-full bg-neutral-400" />
          <span className="size-2.5 rounded-full bg-neutral-400" />
          <span className="ml-3 rounded bg-white px-3 py-0.5 text-xs text-neutral-500">
            {t('address')}
          </span>
        </div>
      )}
      <header className="border-site-border bg-site-surface flex shrink-0 items-center justify-between border-b px-4 py-3">
        <span className="font-site-heading text-site-primary text-xl font-semibold">
          {t('brand')}
        </span>
        {!isMobile && (
          <nav
            aria-hidden="true"
            className="text-site-text flex gap-5 text-sm font-medium"
          >
            <span>{t('navHome')}</span>
            <span>{t('navCatalog')}</span>
            <span>{t('navAbout')}</span>
          </nav>
        )}
      </header>
      <div
        data-testid="device-scroll"
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {children}
      </div>
    </section>
  )

  return (
    <div
      ref={holder}
      className="flex min-h-[20rem] min-w-0 flex-1 justify-center"
    >
      {isMobile ? (
        frame
      ) : (
        <div className="relative shrink-0" style={{ width: width * scale }}>
          {frame}
        </div>
      )}
    </div>
  )
}

/**
 * Linha única de ajuda da aba (texto pequeno, uma linha): o texto completo
 * fica no `title` para não roubar altura da tela do preview.
 */
export function TabHint({
  title,
  children
}: {
  title: string
  children: ReactNode
}) {
  return (
    <p title={title} className="text-muted-foreground truncate text-xs">
      {children}
    </p>
  )
}

/** Botão "de mentira" no estilo do site (ilustrativo: não faz nada). */
export function SiteButton({
  children,
  variant = 'primary',
  disabled,
  className,
  onClick,
  ...rest
}: {
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost'
  disabled?: boolean
  className?: string
  onClick?: () => void
} & Omit<React.ComponentProps<'button'>, 'className' | 'onClick'>) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-md px-5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        variant === 'primary' && 'bg-site-primary text-white',
        variant === 'secondary' && 'bg-site-secondary text-site-text',
        variant === 'ghost' && 'text-site-primary bg-transparent',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
