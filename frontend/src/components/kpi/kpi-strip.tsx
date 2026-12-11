'use client'

import {
  Children,
  type ReactNode,
  useCallback,
  useRef,
  useSyncExternalStore
} from 'react'
import { ChartColumnBig } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { useScrollNudge } from '@/hooks/use-scroll-nudge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { HeaderMenuItem } from '@/components/layout/header-menu'
import { HeaderActions } from '@/components/layout/page-shell'
import { KpiStripContext } from '@/components/kpi/kpi'

const STORAGE_PREFIX = 'preciosas:kpis:collapsed:'
const CHANGE_EVENT = 'preciosas:kpis-collapsed'

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener(CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener(CHANGE_EVENT, callback)
  }
}

function read(key: string) {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

/**
 * Lembra (por tela) se os indicadores estão recolhidos. Usa
 * useSyncExternalStore para o servidor e a 1ª pintura do cliente concordarem
 * (aberto) e só então aplicar o valor salvo, sem aviso de hidratação.
 */
export function useKpiStripCollapsed(id: string) {
  const key = `${STORAGE_PREFIX}${id}`
  const collapsed = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => false
  )
  const setCollapsed = useCallback(
    (value: boolean) => {
      try {
        if (value) window.localStorage.setItem(key, '1')
        else window.localStorage.removeItem(key)
      } catch {
        // Armazenamento indisponível: a escolha vale só nesta visita.
      }
      window.dispatchEvent(new Event(CHANGE_EVENT))
    },
    [key]
  )
  return [collapsed, setCollapsed] as const
}

/**
 * Fileira de indicadores no topo das listagens (abaixo do cabeçalho, antes
 * das abas/busca da tabela).
 *
 *  - Desktop: grade numa linha; o destaque (`highlight`, ex.: KpiChart) vem
 *    primeiro com largura fixa e os KpiStat dividem o resto (170–230 px).
 *  - Mobile: rolagem horizontal com snap, dois KpiStat visíveis por vez; o
 *    destaque fica no fim da fileira.
 *  - Recolher/expandir pelo botão no cabeçalho; a escolha fica salva.
 */
export function KpiStrip({
  id,
  highlight,
  children,
  className
}: {
  /** Identifica a tela para lembrar se está recolhida. */
  id: string
  highlight?: ReactNode
  children: ReactNode
  className?: string
}) {
  const t = useTranslations('Kpi')
  const [collapsed, setCollapsed] = useKpiStripCollapsed(id)
  const regionId = `kpi-strip-${id}`
  const scrollerRef = useRef<HTMLDivElement>(null)
  useScrollNudge(scrollerRef, `kpi-strip:${id}`, [collapsed])
  const label = collapsed ? t('showStrip') : t('hideStrip')

  return (
    <>
      <HeaderActions>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              aria-expanded={!collapsed}
              aria-controls={regionId}
              data-state={collapsed ? 'off' : 'on'}
              onClick={() => setCollapsed(!collapsed)}
              className="text-muted-foreground data-[state=on]:text-primary hidden md:inline-flex"
            >
              <ChartColumnBig />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </HeaderActions>
      <HeaderMenuItem
        icon={ChartColumnBig}
        label={t('stripLabel')}
        closeOnSelect={false}
        onSelect={() => setCollapsed(!collapsed)}
        checked={!collapsed}
      />
      <section
        id={regionId}
        data-tour-id="kpis"
        aria-label={t('stripLabel')}
        inert={collapsed}
        className={cn(
          'grid shrink-0 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr] border-b',
          className
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <KpiStripContext.Provider value>
            <div
              ref={scrollerRef}
              className={cn(
                'flex snap-x [scrollbar-width:none] md:[scrollbar-width:thin] snap-mandatory scroll-px-3 gap-3 overflow-x-auto overscroll-x-contain px-3 py-3',
                'md:grid md:snap-none md:auto-cols-[minmax(170px,230px)] md:grid-flow-col md:px-4',
                highlight &&
                  'md:grid-cols-[minmax(290px,330px)] xl:grid-cols-[340px]'
              )}
            >
              {highlight && (
                <div className="order-last flex w-[86%] max-w-[360px] shrink-0 snap-start md:order-first md:w-auto md:max-w-none [&>*]:flex-1">
                  {highlight}
                </div>
              )}
              {Children.map(children, (child) =>
                child ? (
                  <div className="flex w-[calc((100%-0.75rem)/2)] shrink-0 snap-start md:w-auto">
                    {child}
                  </div>
                ) : null
              )}
            </div>
          </KpiStripContext.Provider>
        </div>
      </section>
    </>
  )
}

/** Corpo da listagem abaixo da KpiStrip: ocupa o resto da altura. */
export function KpiStripBody({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col">{children}</div>
}
