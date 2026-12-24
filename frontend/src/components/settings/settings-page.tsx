'use client'

import { useScrollNudge } from '@/hooks/use-scroll-nudge'
import { type ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Tabs as TabsPrimitive } from 'radix-ui'
import {
  type LucideIcon,
  MessageCircle,
  History,
  Palette,
  ShieldCheck,
  Sparkles,
  UserRound
} from 'lucide-react'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { HistoryTab } from '@/components/settings/history-tab'
import { AppearanceForm } from '@/components/settings/appearance-form'
import { ProfileForm } from '@/components/settings/profile-form'
import { SecurityForm } from '@/components/settings/security-form'
import { OrdersOptInCard } from '@/components/settings/orders-opt-in-card'
import { useAuthStore } from '@/stores/use-auth-store'
import { OnboardingSettings } from '@/components/onboarding/onboarding-settings'

export type SettingsSectionId =
  | 'profile'
  | 'contacts'
  | 'security'
  | 'appearance'
  | 'tour'
  | 'history'

type Section = {
  id: SettingsSectionId
  icon: LucideIcon
  content: ReactNode
  /** Seção só para revendedoras (ex.: receber contatos do site). */
  resellerOnly?: boolean
  /** Seção só para a administração. */
  adminOnly?: boolean
}

const SECTIONS: Section[] = [
  { id: 'profile', icon: UserRound, content: <ProfileForm /> },
  {
    id: 'contacts',
    icon: MessageCircle,
    content: <OrdersOptInCard />,
    resellerOnly: true
  },
  { id: 'security', icon: ShieldCheck, content: <SecurityForm /> },
  { id: 'appearance', icon: Palette, content: <AppearanceForm /> },
  { id: 'tour', icon: Sparkles, content: <OnboardingSettings /> },
  { id: 'history', icon: History, content: <HistoryTab />, adminOnly: true }
]

/** Parâmetro da URL que guarda a seção aberta (`?tab=security`). */
export const SETTINGS_TAB_PARAM = 'tab'

export function parseSettingsSection(
  value: string | null | undefined
): SettingsSectionId {
  return SECTIONS.find((section) => section.id === value)?.id ?? 'profile'
}

/**
 * Troca a seção na URL sem navegar nem rolar: o Next sincroniza
 * `useSearchParams` com `history.replaceState`. Replace (e não push) para o
 * "voltar" sair das configurações em vez de passear pelas abas.
 */
function writeSectionToUrl(id: SettingsSectionId) {
  const url = new URL(window.location.href)
  if (id === 'profile') url.searchParams.delete(SETTINGS_TAB_PARAM)
  else url.searchParams.set(SETTINGS_TAB_PARAM, id)
  window.history.replaceState(null, '', url)
}

/**
 * Configurações em abas de verdade: só o painel da seção escolhida aparece.
 * Desktop: lista lateral fixa + painel que rola por dentro. Celular: abas
 * horizontais roláveis no topo + painel que rola por dentro.
 *
 * Antes era uma página longa com navegação por âncora (scrollIntoView +
 * scrollspy). O scrollIntoView rolava também o <main> do SidebarInset
 * (overflow: hidden), levando cabeçalho e navegação para fora da tela sem
 * volta, e o scrollspy marcava outra seção quando a última não alcançava o
 * topo.
 */
function SettingsTabs() {
  const t = useTranslations('Settings')
  const isMobile = useIsMobile()
  const isReseller = useAuthStore((state) => state.user?.role === 'RESELLER')
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const sections = SECTIONS.filter(
    (s) => (!s.resellerOnly || isReseller) && (!s.adminOnly || isAdmin)
  )
  const tabParam = useSearchParams().get(SETTINGS_TAB_PARAM)
  // Seção restrita pedida por quem não pode vê-la cai no perfil
  const parseVisible = (value: string | null | undefined) => {
    const id = parseSettingsSection(value)
    return sections.some((s) => s.id === id) ? id : 'profile'
  }
  const [active, setActive] = useState<SettingsSectionId>(() =>
    parseVisible(tabParam)
  )
  const listRef = useRef<HTMLDivElement>(null)
  useScrollNudge(listRef, 'settings-tabs')
  const panelsRef = useRef<HTMLDivElement>(null)

  // Link externo para outra aba (ex.: busca do Ctrl+K) com a página aberta
  useEffect(() => {
    setActive(parseVisible(tabParam))
  }, [tabParam, isReseller, isAdmin])

  // Celular: mantém a aba ativa visível na faixa rolável. Rola só a faixa,
  // nunca os ancestrais (scrollIntoView rolaria a página inteira).
  useEffect(() => {
    const list = listRef.current
    const trigger = list?.querySelector<HTMLElement>(
      `[data-section="${active}"]`
    )
    if (!list || !trigger || list.scrollWidth <= list.clientWidth) return
    const left = trigger.offsetLeft - list.offsetLeft
    const right = left + trigger.offsetWidth
    if (left < list.scrollLeft) list.scrollTo({ left: left - 16 })
    else if (right > list.scrollLeft + list.clientWidth)
      list.scrollTo({ left: right - list.clientWidth + 16 })
  }, [active])

  const onValueChange = (value: string) => {
    const id = parseVisible(value)
    setActive(id)
    writeSectionToUrl(id)
    // Cada painel começa do topo
    for (const panel of panelsRef.current?.querySelectorAll(
      '[role=tabpanel]'
    ) ?? [])
      panel.scrollTop = 0
  }

  return (
    <TabsPrimitive.Root
      value={active}
      onValueChange={onValueChange}
      orientation={isMobile ? 'horizontal' : 'vertical'}
      className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col md:flex-row md:gap-8 md:px-6"
    >
      <TabsPrimitive.List
        ref={listRef}
        aria-label={t('sectionsLabel')}
        // No celular a faixa rola: o esmaecido à direita indica que há mais
        className="flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2 [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)] [scrollbar-width:none] md:w-[200px] md:flex-col md:overflow-visible md:border-0 md:px-0 md:pt-6 md:[mask-image:none]"
      >
        {sections.map(({ id, icon: Icon }) => (
          <TabsPrimitive.Trigger
            key={id}
            value={id}
            data-section={id}
            className={cn(
              'flex h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors outline-none md:h-9',
              'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
              'data-[state=active]:bg-muted data-[state=active]:text-foreground',
              'focus-visible:ring-ring/50 focus-visible:ring-[3px]'
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {t(id)}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>

      <div ref={panelsRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {sections.map(({ id, icon: Icon, content }) => (
          <TabsPrimitive.Content
            key={id}
            value={id}
            // Montados sempre: trocar de aba não perde o que foi digitado
            forceMount
            hidden={active !== id}
            className={cn(
              'scrollbar-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pt-4 pb-8 outline-none md:-mx-1 md:px-1 md:pt-6',
              'focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:ring-inset'
            )}
          >
            <div className="space-y-0.5">
              <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
                <Icon className="text-primary size-4" aria-hidden="true" />
                {t(id)}
              </h2>
              <p className="text-muted-foreground text-sm">
                {t(`sections.${id}`)}
              </p>
            </div>
            {/* O histórico só consulta a API quando a aba é aberta */}
            {id === 'history' && active !== id ? null : content}
          </TabsPrimitive.Content>
        ))}
      </div>
    </TabsPrimitive.Root>
  )
}

export function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsTabs />
    </Suspense>
  )
}
