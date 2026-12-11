'use client'

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState
} from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Moon, Search, Sun } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { useTheme } from '@/components/theme-provider'
import { Link } from '@/lib/i18n/navigation'
import { useCommandMenu } from '@/components/layout/command-menu'
import { HeaderMenu, HeaderMenuProvider } from '@/components/layout/header-menu'
import type { PageArea } from '@/components/layout/page-index'
import { NotificationBell } from '@/components/notifications/notification-center'
import {
  BusinessRulesHelp,
  type BusinessRulesTopic
} from '@/components/business-rules/business-rules-help'

const HeaderSlotContext = createContext<HTMLElement | null>(null)

/**
 * Coloca ações da página (ex.: "Novo fornecedor") no cabeçalho fixo, mesmo
 * sendo renderizadas dentro do componente cliente da página.
 */
export function HeaderActions({ children }: { children: ReactNode }) {
  const target = useContext(HeaderSlotContext)
  if (!target) return null
  return createPortal(children, target)
}

function useIsMac() {
  const [isMac, setIsMac] = useState(true)
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform))
  }, [])
  return isMac
}

function SearchButton() {
  const t = useTranslations('CommandMenu')
  const { open } = useCommandMenu()
  const isMac = useIsMac()
  return (
    <>
      <button
        type="button"
        data-tour-id="search"
        onClick={open}
        className="bg-muted/50 hover:bg-muted text-muted-foreground hidden h-8 w-full max-w-72 items-center gap-2 rounded-lg border px-2.5 text-sm transition-colors md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1 truncate text-left">{t('searchButton')}</span>
        <KbdGroup>
          <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        data-tour-id="search"
        onClick={open}
        aria-label={t('searchButton')}
      >
        <Search />
      </Button>
    </>
  )
}

function ThemeButton() {
  const t = useTranslations('CommandMenu')
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          aria-label={t('toggleTheme')}
          className="text-muted-foreground hidden sm:inline-flex"
        >
          <Moon className="dark:hidden" />
          <Sun className="hidden dark:block" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t('toggleTheme')}</TooltipContent>
    </Tooltip>
  )
}

type PageShellProps = {
  area: PageArea
  /** Chave em `PageIndex.<area>.<pageId>`. */
  pageId: string
  helpTopic?: BusinessRulesTopic
  backHref?: string
  /**
   * `fixed` (listagens/painéis): a página não rola, só os insets internos.
   * `scroll` (formulários, ajuda): o conteúdo rola abaixo do cabeçalho.
   */
  mode?: 'fixed' | 'scroll'
  children: ReactNode
}

export function PageShell({
  area,
  pageId,
  helpTopic,
  backHref,
  mode = 'fixed',
  children
}: PageShellProps) {
  const t = useTranslations(`PageIndex.${area}`)
  const tCommon = useTranslations('Common')
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const title = t(`${pageId}.title`)

  useEffect(() => {
    document.title = `${title} · Preciosas Semijoias`
  }, [title])

  return (
    <HeaderSlotContext.Provider value={slot}>
      <HeaderMenuProvider>
        <div className="flex h-full min-h-0 flex-col">
          <header className="bg-background/80 sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b px-3 backdrop-blur md:px-4">
            <SidebarTrigger className="-ml-1 shrink-0" />
            <Separator
              orientation="vertical"
              className="mx-1 h-4 data-[orientation=vertical]:self-center!"
            />
            {backHref && (
              <Button
                asChild
                variant="ghost"
                size="icon-sm"
                aria-label={tCommon('back')}
                className="shrink-0"
              >
                <Link href={backHref as '/home'}>
                  <ArrowLeft />
                </Link>
              </Button>
            )}
            <h1 className="min-w-0 truncate text-base font-semibold tracking-tight md:text-lg">
              {title}
            </h1>
            <div className="flex min-w-0 flex-1 justify-end md:justify-center md:px-4">
              <SearchButton />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {helpTopic && (
                <BusinessRulesHelp
                  topic={helpTopic}
                  variant="icon"
                  className="hidden md:inline-flex"
                />
              )}
              <ThemeButton />
              <div className="hidden md:flex">
                <NotificationBell area={area} />
              </div>
              <HeaderMenu area={area} helpTopic={helpTopic} />
            </div>
            <div
              ref={setSlot}
              className={cn('flex shrink-0 items-center gap-2', 'empty:hidden')}
            />
          </header>
          <div
            className={cn(
              'min-h-0 flex-1',
              mode === 'scroll'
                ? 'scrollbar-thin overflow-y-auto'
                : 'flex flex-col overflow-hidden'
            )}
          >
            {children}
          </div>
        </div>
      </HeaderMenuProvider>
    </HeaderSlotContext.Provider>
  )
}
