'use client'

import { type ComponentType, useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  type AttentionSignal,
  toneRank
} from '@/components/dashboard/attention'
import { SidebarSignals, TONE_PILL } from '@/components/dashboard/attention-ui'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar'
import { Link } from '@/lib/i18n/navigation'
import { cn } from '@/lib/utils'
import { useSidebarGroups } from '@/stores/use-sidebar-groups'

export type SidebarNavItem = {
  title: string
  url: string
  icon: ComponentType<{ className?: string }>
  isActive: boolean
  /** Contadores ao lado do nome (pendências, atrasos, avisos). */
  signals?: AttentionSignal[]
}

type Props = {
  /** `escopo:grupo` (ex.: `admin:stock`): chave onde a escolha de recolher fica guardada. */
  id: string
  /** Sem rótulo, mostra só os itens (grupo fixo, como o Painel). */
  label?: string
  items: SidebarNavItem[]
  /** Chamado ao clicar num item (fecha o menu no celular). */
  onNavigate?: () => void
}

/** Soma os contadores dos itens e fica com o tom mais urgente. */
function summarize(items: SidebarNavItem[]) {
  const all = items.flatMap((i) => i.signals ?? [])
  if (all.length === 0) return null
  const total = all.reduce((sum, s) => sum + s.value, 0)
  const tone = all.reduce((best, s) =>
    toneRank(s.tone) < toneRank(best.tone) ? s : best
  ).tone
  return total > 0 ? { total, tone } : null
}

/**
 * Grupo do menu lateral que recolhe (Collapsible do shadcn). Abre por padrão;
 * a escolha fica guardada no aparelho. Entrar numa tela do grupo recolhido
 * abre o grupo, e o tour guiado força todos abertos. Recolhido, mostra a soma
 * das pendências dos itens ao lado do rótulo.
 */
export function SidebarNavGroup({ id, label, items, onNavigate }: Props) {
  const t = useTranslations('AdminSidebar')
  const closed = useSidebarGroups((s) => !!s.closed[id])
  const forceOpen = useSidebarGroups((s) => s.forceOpen)
  const setOpen = useSidebarGroups((s) => s.setOpen)
  // Só confia na escolha guardada depois de montar (o servidor renderiza tudo aberto).
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const hasActive = items.some((i) => i.isActive)
  useEffect(() => {
    if (hasActive) setOpen(id, true)
  }, [hasActive, id, setOpen])

  const open = forceOpen || !mounted || !closed
  const summary = summarize(items)

  const menu = (
    <SidebarGroupContent>
      <SidebarMenu>
        {items.map((item) => (
          <SidebarMenuItem key={item.url}>
            <SidebarMenuButton
              asChild
              isActive={item.isActive}
              className="min-h-11 md:min-h-8"
            >
              <Link
                href={item.url as '/home'}
                className="flex justify-between"
                onClick={onNavigate}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <item.icon className="size-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </span>
                <SidebarSignals signals={item.signals} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroupContent>
  )

  if (!label) {
    return <SidebarGroup className="py-1">{menu}</SidebarGroup>
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => setOpen(id, next)}
      className="group/collapsible"
    >
      <SidebarGroup className="py-1">
        <SidebarGroupLabel asChild>
          <CollapsibleTrigger className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground w-full cursor-pointer gap-2 text-left">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {!open && summary && (
              <span
                title={t('pending')}
                className={cn(
                  'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums',
                  TONE_PILL[summary.tone]
                )}
              >
                <span aria-hidden>
                  {summary.total > 99 ? '99+' : summary.total}
                </span>
                <span className="sr-only">{t('pending')}</span>
              </span>
            )}
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 transition-transform group-data-[state=closed]/collapsible:-rotate-90"
            />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>{menu}</CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  )
}
