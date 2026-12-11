'use client'

import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Search, Sparkles, X } from 'lucide-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useOnboarding } from '@/components/onboarding/onboarding-provider'
import { useAuthStore } from '@/stores/use-auth-store'

type FlowStep = { title: string; what: string; piece: string }
type HowTo = { title: string; steps: string[] }
type StatusItem = { name: string; meaning: string }
type StatusGroup = { id: string; title: string; items: StatusItem[] }
type Faq = { q: string; a: string }
type SiteCatalogSection = { title: string; body: string[] }
type SiteCatalog = {
  title: string
  intro: string
  sections: SiteCatalogSection[]
}

type HelpPageProps = {
  area: 'admin' | 'reseller'
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function SectionTitle({
  id,
  title,
  intro
}: {
  id: string
  title: string
  intro?: string
}) {
  return (
    <div id={id} className="scroll-mt-36 space-y-1">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {intro && <p className="text-muted-foreground text-sm">{intro}</p>}
    </div>
  )
}

/**
 * `true` quando a sentinela (logo antes da barra fixa) saiu da área visível
 * do contêiner que rola, ou seja, a barra grudou no topo e há conteúdo
 * passando por baixo dela.
 */
function useIsStuck(sentinelRef: RefObject<HTMLElement | null>) {
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { root: getScrollParent(sentinel) }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [sentinelRef])
  return stuck
}

function getScrollParent(node: HTMLElement): HTMLElement | null {
  let current = node.parentElement
  while (current) {
    const { overflowY } = getComputedStyle(current)
    if (overflowY === 'auto' || overflowY === 'scroll') return current
    current = current.parentElement
  }
  return null
}

export function HelpPage({ area }: HelpPageProps) {
  const t = useTranslations('Help')
  const role = useAuthStore((state) => state.user?.role)
  const { startOnboarding } = useOnboarding()
  const [query, setQuery] = useState('')
  const [openItems, setOpenItems] = useState<string[]>([])
  const sentinelRef = useRef<HTMLDivElement>(null)
  const stuck = useIsStuck(sentinelRef)

  const profile: 'admin' | 'assistant' | 'reseller' =
    area === 'reseller'
      ? 'reseller'
      : role === 'ASSISTANT'
        ? 'assistant'
        : 'admin'

  const flow = t.raw(
    `flow.${profile === 'reseller' ? 'reseller' : 'admin'}`
  ) as FlowStep[]
  const howTo = t.raw(`howTo.${profile}`) as HowTo[]
  // Pedidos só existem para a administradora e para a revendedora: o suporte não os vê.
  // Qualidade (peça reservada, remessa, desfechos) é só da administração.
  const statusGroups = (t.raw('status.groups') as StatusGroup[]).filter(
    (group) =>
      !(
        (group.id === 'order' ||
          group.id === 'promotion' ||
          group.id === 'cartRule') &&
        profile === 'assistant'
      ) &&
      !(
        (group.id === 'quality' || group.id === 'specs') &&
        profile === 'reseller'
      )
  )
  const faq = t.raw(`faq.${profile}`) as Faq[]
  // Artigo "Catálogo do site": só a administradora gerencia o catálogo.
  const siteCatalog =
    profile === 'admin' ? (t.raw('siteCatalog') as SiteCatalog) : null

  const subtitleKey = {
    admin: 'subtitleAdmin',
    assistant: 'subtitleAssistant',
    reseller: 'subtitleReseller'
  }[profile] as 'subtitleAdmin' | 'subtitleAssistant' | 'subtitleReseller'

  const q = normalize(query.trim())
  const searching = q.length > 0

  const filtered = useMemo(() => {
    if (!searching) {
      return {
        flow: flow.map((step, index) => ({ step, index })),
        howTo: howTo.map((item, index) => ({ item, index })),
        statusGroups: statusGroups.map((group) => ({
          group,
          items: group.items
        })),
        faq: faq.map((item, index) => ({ item, index })),
        siteCatalog: siteCatalog?.sections ?? []
      }
    }
    const matches = (...parts: string[]) =>
      normalize(parts.join(' ')).includes(q)
    return {
      flow: flow
        .map((step, index) => ({ step, index }))
        .filter(({ step }) => matches(step.title, step.what, step.piece)),
      howTo: howTo
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => matches(item.title, ...item.steps)),
      statusGroups: statusGroups
        .map((group) => ({
          group,
          items: group.items.filter((item) =>
            matches(group.title, item.name, item.meaning)
          )
        }))
        .filter(({ items }) => items.length > 0),
      faq: faq
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => matches(item.q, item.a)),
      siteCatalog: (siteCatalog?.sections ?? []).filter((section) =>
        matches(siteCatalog?.title ?? '', section.title, ...section.body)
      )
    }
  }, [searching, q, flow, howTo, statusGroups, faq, siteCatalog])

  const nothingFound =
    searching &&
    filtered.flow.length === 0 &&
    filtered.howTo.length === 0 &&
    filtered.statusGroups.length === 0 &&
    filtered.siteCatalog.length === 0 &&
    filtered.faq.length === 0

  const navItems = [
    { id: 'how-it-works', label: t('nav.flow') },
    { id: 'how-to', label: t('nav.howTo') },
    ...(siteCatalog
      ? [{ id: 'site-catalog', label: t('nav.siteCatalog') }]
      : []),
    { id: 'statuses', label: t('nav.status') },
    { id: 'faq', label: t('nav.faq') }
  ]

  return (
    <div className="w-full pb-10">
      <p className="text-muted-foreground mx-auto max-w-3xl px-4 pt-4 pb-3 text-sm">
        {t(subtitleKey)}
      </p>
      {/* Sentinela: quando sai de vista, a barra de busca está grudada */}
      <div ref={sentinelRef} aria-hidden="true" className="h-px -mb-px" />
      <div
        data-stuck={stuck}
        className={cn(
          // Ocupa a largura toda do painel: o conteúdo nunca aparece pelas
          // laterais. Vidro fosco na cor do tema; borda e sombra só ao rolar.
          // z-20: os círculos numerados do fluxo são itens flex com z-10 e
          // passavam por cima da barra.
          'sticky top-0 z-20 border-b border-transparent transition-[background-color,border-color,box-shadow] duration-200',
          'bg-background supports-[backdrop-filter]:bg-background/75 supports-[backdrop-filter]:backdrop-blur-md supports-[backdrop-filter]:backdrop-saturate-150',
          'data-[stuck=true]:border-border data-[stuck=true]:shadow-[0_10px_20px_-14px_rgb(0_0_0/0.35)] dark:data-[stuck=true]:shadow-[0_10px_24px_-12px_rgb(0_0_0/0.8)]'
        )}
      >
        <div className="mx-auto max-w-3xl space-y-2 px-4 py-2">
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchLabel')}
              className="h-10 pr-11 pl-9"
            />
            {searching && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-1/2 right-0.5 size-9 -translate-y-1/2"
                onClick={() => setQuery('')}
                aria-label={t('clearSearch')}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
          <nav
            aria-label={t('title')}
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]"
          >
            {navItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="bg-muted hover:bg-muted/70 inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-sm font-medium md:min-h-8"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-8 px-4 pt-6">
        {nothingFound && (
          <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
            {t('searchEmpty')}
          </p>
        )}

        {filtered.flow.length > 0 && (
          <section className="space-y-4">
            <SectionTitle
              id="how-it-works"
              title={t('flow.title')}
              intro={t('flow.intro')}
            />
            <ol className="relative space-y-0">
              {filtered.flow.map(({ step, index }, position) => {
                const isLastItem = position === filtered.flow.length - 1
                return (
                  <li key={step.title} className="relative flex gap-3 pb-6">
                    {!isLastItem && (
                      <span
                        className="bg-border absolute top-9 bottom-0 left-4 w-px"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className="bg-primary text-primary-foreground z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <h3 className="pt-1 text-base font-semibold">
                        <span className="sr-only">
                          {t('flow.stepLabel', { number: index + 1 })}:{' '}
                        </span>
                        {step.title}
                      </h3>
                      <p className="text-muted-foreground text-sm leading-relaxed">
                        {step.what}
                      </p>
                      <p className="bg-muted inline-block max-w-full rounded-md px-2.5 py-1.5 text-xs leading-snug">
                        <span className="text-muted-foreground">
                          {t('flow.pieceLabel')}{' '}
                        </span>
                        <span className="font-medium">{step.piece}</span>
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        {filtered.howTo.length > 0 && (
          <section className="space-y-3">
            <SectionTitle
              id="how-to"
              title={t('howTo.title')}
              intro={t('howTo.intro')}
            />
            <Accordion
              type="multiple"
              value={
                searching
                  ? filtered.howTo.map(({ index }) => `howto-${index}`)
                  : openItems
              }
              onValueChange={searching ? undefined : setOpenItems}
              className="rounded-lg border px-3"
            >
              {filtered.howTo.map(({ item, index }) => (
                <AccordionItem key={item.title} value={`howto-${index}`}>
                  <AccordionTrigger className="min-h-11 text-left text-sm font-medium sm:text-base">
                    {item.title}
                  </AccordionTrigger>
                  <AccordionContent>
                    <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
                      {item.steps.map((stepText) => (
                        <li key={stepText}>{stepText}</li>
                      ))}
                    </ol>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        )}

        {siteCatalog && filtered.siteCatalog.length > 0 && (
          <section className="space-y-3">
            <SectionTitle
              id="site-catalog"
              title={siteCatalog.title}
              intro={siteCatalog.intro}
            />
            <div className="space-y-3">
              {filtered.siteCatalog.map((section) => (
                <Card key={section.title}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{section.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {section.body.map((paragraph) => (
                      <p
                        key={paragraph}
                        className="text-muted-foreground text-sm leading-relaxed"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {filtered.statusGroups.length > 0 && (
          <section className="space-y-3">
            <SectionTitle
              id="statuses"
              title={t('status.title')}
              intro={t('status.intro')}
            />
            <div className="space-y-4">
              {filtered.statusGroups.map(({ group, items }) => (
                <Card
                  key={group.id}
                  id={`status-${group.id}`}
                  className="scroll-mt-20"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{group.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="divide-y">
                      {items.map((item) => (
                        <div
                          key={item.name}
                          className="space-y-1 py-3 first:pt-0 last:pb-0"
                        >
                          <dt>
                            <span className="bg-muted inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold">
                              {item.name}
                            </span>
                          </dt>
                          <dd className="text-muted-foreground text-sm leading-relaxed">
                            {item.meaning}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {filtered.faq.length > 0 && (
          <section className="space-y-3">
            <SectionTitle id="faq" title={t('faq.title')} />
            <Accordion
              type="multiple"
              value={
                searching
                  ? filtered.faq.map(({ index }) => `faq-${index}`)
                  : openItems
              }
              onValueChange={searching ? undefined : setOpenItems}
              className="rounded-lg border px-3"
            >
              {filtered.faq.map(({ item, index }) => (
                <AccordionItem key={item.q} value={`faq-${index}`}>
                  <AccordionTrigger className="min-h-11 text-left text-sm font-medium sm:text-base">
                    {item.q}
                  </AccordionTrigger>
                  <AccordionContent>
                    <p className="text-sm leading-relaxed">{item.a}</p>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        )}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4" />
              {t('tourTitle')}
            </CardTitle>
            <CardDescription>{t('tourDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={startOnboarding}
            >
              <Sparkles className="mr-2 size-4" />
              {t('tourButton')}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
