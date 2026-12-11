import type { ComponentType } from 'react'
import {
  ArrowLeftRight,
  Bell,
  BarChart3,
  Box,
  CircleHelp,
  ClipboardCheck,
  FileBox,
  GalleryHorizontalEnd,
  Globe,
  HandCoins,
  Inbox,
  Megaphone,
  PackageOpen,
  PartyPopper,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Truck,
  UserRound,
  Users
} from 'lucide-react'
import type { Placement } from './tour-geometry'

export type TourRole = 'ADMIN' | 'ASSISTANT' | 'RESELLER'

export const TOUR_ROLES: TourRole[] = ['ADMIN', 'ASSISTANT', 'RESELLER']

/**
 * - `intro`: boas-vindas, cartão centrado com ilustração.
 * - `spot`: aponta para um elemento real da tela.
 * - `outro`: encerramento, cartão centrado com o CTA da primeira ação.
 */
export type TourStepKind = 'intro' | 'spot' | 'outro'

export type TourStep = {
  /** Chave em `Onboarding.<perfil>.steps.<id>`. */
  id: string
  kind: TourStepKind
  icon: ComponentType<{ className?: string }>
  /** Seletores do alvo, em ordem de preferência (o primeiro visível vence). */
  target?: string[]
  /** O alvo fica na sidebar: no celular abre o menu, no desktop expande. */
  inSidebar?: boolean
  placement?: Placement
  /** Destino do CTA do encerramento. */
  href?: string
  /** Outros elementos que entram no mesmo recorte (ex.: dois itens do menu). */
  also?: string[]
  /**
   * Passo que só faz sentido se o elemento existir na tela (ex.: sino de
   * notificações). Sem ele no DOM, o passo sai do tour em vez de virar
   * cartão centrado.
   */
  optional?: boolean
}

export const roleMessageKey: Record<
  TourRole,
  'admin' | 'assistant' | 'reseller'
> = {
  ADMIN: 'admin',
  ASSISTANT: 'assistant',
  RESELLER: 'reseller'
}

/** Âncora estável (`data-tour-id` ou `data-tour`) e, como reserva, o link do menu. */
export function tourTarget(id: string, menuHref?: string) {
  const selectors = [`[data-tour-id="${id}"]`, `[data-tour="${id}"]`]
  if (menuHref) {
    selectors.push(`[data-sidebar="menu-button"][href$="${menuHref}"]`)
  }
  return selectors
}

function menuStep(
  id: string,
  icon: TourStep['icon'],
  href: string,
  alsoHref?: string
): TourStep {
  return {
    id,
    kind: 'spot',
    icon,
    inSidebar: true,
    target: tourTarget(`nav-${href.split('/').pop()}`, href),
    also: alsoHref
      ? tourTarget(`nav-${alsoHref.split('/').pop()}`, alsoHref)
      : undefined
  }
}

const notifications: TourStep = {
  id: 'notifications',
  kind: 'spot',
  icon: Bell,
  target: tourTarget('notifications'),
  placement: 'bottom',
  optional: true
}

const kpis: TourStep = {
  id: 'kpis',
  kind: 'spot',
  icon: BarChart3,
  target: tourTarget('kpis'),
  placement: 'bottom'
}

const search: TourStep = {
  id: 'search',
  kind: 'spot',
  icon: Search,
  target: tourTarget('search'),
  placement: 'bottom'
}

const STEPS: Record<TourRole, TourStep[]> = {
  ADMIN: [
    { id: 'welcome', kind: 'intro', icon: Sparkles },
    kpis,
    menuStep('suppliers', Store, '/home/suppliers'),
    menuStep('batches', PackageOpen, '/home/batches'),
    // Qualidade (ADMIN e ASSISTANT): fica no menu, no grupo Estoque, depois de Peças.
    menuStep('quality', ShieldAlert, '/home/quality'),
    // Combinado e conferência (2b): vive no detalhe do lote, no menu Lotes.
    menuStep('conference', ClipboardCheck, '/home/batches'),
    menuStep('shipments', Truck, '/home/shipments'),
    menuStep('sales', ShoppingBag, '/home/sales'),
    menuStep('returns', ArrowLeftRight, '/home/returns', '/home/transfers'),
    // Pedidos (só ADMIN): no menu fica no grupo Loja online; aqui vem depois das movimentações.
    menuStep('orders', Inbox, '/home/orders'),
    // Catálogo do site (só ADMIN): dois passos apontando para o mesmo item do menu.
    menuStep('catalog', GalleryHorizontalEnd, '/home/catalog'),
    menuStep('catalogOrder', GalleryHorizontalEnd, '/home/catalog'),
    // Promoções (só ADMIN): grupo Loja online, logo depois do Catálogo.
    menuStep('promotions', Tag, '/home/promotions'),
    // Campanhas (só ADMIN): grupo Loja online, logo depois de Promoções.
    menuStep('campaigns', Megaphone, '/home/campaigns'),
    menuStep('customers', UserRound, '/home/customers'),
    menuStep('siteSettings', Globe, '/home/site-settings'),
    search,
    notifications,
    { id: 'done', kind: 'outro', icon: PartyPopper, href: '/home/suppliers' }
  ],
  ASSISTANT: [
    { id: 'welcome', kind: 'intro', icon: Sparkles },
    menuStep('models', FileBox, '/home/models'),
    menuStep('quality', ShieldAlert, '/home/quality'),
    // Combinado e comparação de fornecedores: no detalhe do modelo.
    menuStep('conference', ClipboardCheck, '/home/models'),
    menuStep('shipments', Truck, '/home/shipments'),
    menuStep('returns', ArrowLeftRight, '/home/returns', '/home/transfers'),
    search,
    notifications,
    menuStep('help', CircleHelp, '/home/help'),
    { id: 'done', kind: 'outro', icon: PartyPopper, href: '/home/help' }
  ],
  RESELLER: [
    { id: 'welcome', kind: 'intro', icon: Sparkles },
    kpis,
    menuStep('inventory', Box, '/my-space/inventory'),
    menuStep('customers', Users, '/my-space/customers'),
    menuStep('sales', ShoppingBag, '/my-space/sales'),
    menuStep('installments', HandCoins, '/my-space/sales'),
    menuStep(
      'returns',
      ArrowLeftRight,
      '/my-space/returns',
      '/my-space/transfers'
    ),
    notifications,
    menuStep('help', CircleHelp, '/my-space/help'),
    {
      id: 'done',
      kind: 'outro',
      icon: PartyPopper,
      href: '/my-space/sales/create'
    }
  ]
}

export function getTourSteps(role: TourRole | null): TourStep[] {
  return role ? STEPS[role] : []
}

/** Tira do tour os passos opcionais cujo alvo não existe na tela. */
export function availableTourSteps(
  steps: TourStep[],
  exists: (selectors: string[]) => boolean
) {
  return steps.filter((step) => !step.optional || exists(step.target ?? []))
}

export function toTourRole(role: string | null | undefined): TourRole | null {
  return TOUR_ROLES.includes(role as TourRole) ? (role as TourRole) : null
}

/** Passo válido dentro do tour (protege contra índice fora do intervalo). */
export function clampStep(step: number, total: number) {
  if (total <= 0) return 0
  return Math.min(Math.max(Math.trunc(step) || 0, 0), total - 1)
}

/** Ação do teclado no tour: setas navegam, Esc pula. */
export type TourKeyAction = 'next' | 'previous' | 'skip' | null

export function tourKeyAction(key: string): TourKeyAction {
  switch (key) {
    case 'ArrowRight':
      return 'next'
    case 'ArrowLeft':
      return 'previous'
    case 'Escape':
      return 'skip'
    default:
      return null
  }
}

const STORAGE_PREFIX = 'preciosas-onboarding-complete'

/** Chave de conclusão por perfil: cada papel tem o seu próprio tour. */
export function onboardingStorageKey(role: TourRole) {
  return `${STORAGE_PREFIX}:${role}`
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readTourCompleted(role: TourRole, storage?: StorageLike) {
  try {
    return storage?.getItem(onboardingStorageKey(role)) === 'true'
  } catch {
    return false
  }
}

export function writeTourCompleted(
  role: TourRole,
  completed: boolean,
  storage?: StorageLike
) {
  try {
    if (completed) storage?.setItem(onboardingStorageKey(role), 'true')
    else storage?.removeItem(onboardingStorageKey(role))
  } catch {
    // sem localStorage: o tour só não é lembrado
  }
}
