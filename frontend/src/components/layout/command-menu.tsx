'use client'

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import { Laptop, type LucideIcon, Moon, Plus, Sun } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut
} from '@/components/ui/command'
import { useTheme } from '@/components/theme-provider'
import { usePathname, useRouter } from '@/lib/i18n/navigation'
import { PAGE_INDEX, type PageArea } from '@/components/layout/page-index'
import { useAuthStore } from '@/stores/use-auth-store'

export type CommandRecord = {
  id: string
  label: string
  description?: string
  keywords?: string[]
}

type RecordSource = {
  label: string
  icon?: LucideIcon
  records: CommandRecord[]
}

type CommandMenuContextValue = {
  open: () => void
  setSource: (source: RecordSource | null) => void
}

const CommandMenuContext = createContext<CommandMenuContextValue | null>(null)

export const OPEN_RECORD_EVENT = 'preciosas:open-record'
export const CREATE_INTENT_EVENT = 'preciosas:create'

/**
 * Executa `onCreate` quando a página é aberta com `?new=1` (vindo do ⌘K) ou
 * quando o ⌘K pede "criar" estando já na própria página.
 */
export function useCreateIntent(onCreate?: () => void) {
  useEffect(() => {
    if (!onCreate) return
    const url = new URL(window.location.href)
    if (url.searchParams.get('new') === '1') {
      url.searchParams.delete('new')
      window.history.replaceState(window.history.state, '', url)
      onCreate()
    }
    const handler = () => onCreate()
    window.addEventListener(CREATE_INTENT_EVENT, handler)
    return () => window.removeEventListener(CREATE_INTENT_EVENT, handler)
  }, [!!onCreate])
}

export function useCommandMenu() {
  const context = useContext(CommandMenuContext)
  if (!context) throw new Error('useCommandMenu fora do CommandMenuProvider')
  return context
}

/**
 * Disponibiliza os registros da página atual na busca ⌘K enquanto ela estiver
 * montada. Ao escolher um registro, a tabela abre o painel de detalhes.
 */
export function useRegisterCommandRecords(source: RecordSource | null) {
  const context = useContext(CommandMenuContext)
  const setSource = context?.setSource
  const key = source
    ? `${source.label}:${source.records.length}:${source.records[0]?.id ?? ''}`
    : ''
  useEffect(() => {
    if (!setSource) return
    setSource(source)
    return () => setSource(null)
  }, [setSource, key])
}

export function CommandMenuProvider({
  area,
  children
}: {
  area: PageArea
  children: ReactNode
}) {
  const t = useTranslations('CommandMenu')
  const tIndex = useTranslations(`PageIndex.${area}`)
  const router = useRouter()
  const pathname = usePathname()
  const { setTheme } = useTheme()
  const [isOpen, setIsOpen] = useState(false)
  const [source, setSource] = useState<RecordSource | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setIsOpen((open) => !open)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const run = useCallback((fn: () => void) => {
    setIsOpen(false)
    fn()
  }, [])

  const value = useMemo(() => ({ open: () => setIsOpen(true), setSource }), [])

  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const pages = PAGE_INDEX[area].filter((page) => !page.adminOnly || isAdmin)
  const RecordIcon = source?.icon

  return (
    <CommandMenuContext.Provider value={value}>
      {children}
      <CommandDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={t('title')}
        description={t('description')}
        className="sm:max-w-xl"
      >
        <Command loop>
          <CommandInput placeholder={t('placeholder')} />
          <CommandList className="scrollbar-thin max-h-[min(60svh,420px)]">
            <CommandEmpty>{t('empty')}</CommandEmpty>
            {source && source.records.length > 0 && (
              <>
                <CommandGroup heading={source.label}>
                  {source.records.map((record) => (
                    <CommandItem
                      key={record.id}
                      value={`record:${record.id} ${record.label}`}
                      keywords={[
                        record.label,
                        record.description ?? '',
                        ...(record.keywords ?? [])
                      ]}
                      onSelect={() =>
                        run(() =>
                          window.dispatchEvent(
                            new CustomEvent(OPEN_RECORD_EVENT, {
                              detail: { id: record.id }
                            })
                          )
                        )
                      }
                    >
                      {RecordIcon && <RecordIcon />}
                      <span className="truncate">{record.label}</span>
                      {record.description && (
                        <span className="text-muted-foreground ml-auto truncate text-xs">
                          {record.description}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            <CommandGroup heading={t('pages')}>
              {pages.map((page) => (
                <CommandItem
                  key={page.id}
                  value={`page:${page.id} ${tIndex(`${page.id}.title`)}`}
                  keywords={[
                    tIndex(`${page.id}.title`),
                    tIndex(`${page.id}.description`),
                    tIndex(`${page.id}.keywords`)
                  ]}
                  onSelect={() => run(() => router.push(page.href as '/home'))}
                >
                  <page.icon />
                  <span>{tIndex(`${page.id}.title`)}</span>
                  <span className="text-muted-foreground ml-2 hidden truncate text-xs sm:inline">
                    {tIndex(`${page.id}.description`)}
                  </span>
                  {pathname === page.href && (
                    <CommandShortcut>{t('current')}</CommandShortcut>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading={t('create')}>
              {pages
                .filter((page) => page.createHref)
                .map((page) => (
                  <CommandItem
                    key={`new-${page.id}`}
                    value={`create:${page.id} ${tIndex(`${page.id}.createLabel`)}`}
                    keywords={[
                      t('createKeyword'),
                      tIndex(`${page.id}.title`),
                      tIndex(`${page.id}.keywords`)
                    ]}
                    onSelect={() =>
                      run(() => {
                        const target = page.createHref as string
                        if (target.includes('?new=1') && pathname === page.href)
                          window.dispatchEvent(new Event(CREATE_INTENT_EVENT))
                        else router.push(target as '/home')
                      })
                    }
                  >
                    <Plus />
                    {tIndex(`${page.id}.createLabel`)}
                  </CommandItem>
                ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading={t('preferences')}>
              <CommandItem onSelect={() => run(() => setTheme('light'))}>
                <Sun /> {t('themeLight')}
              </CommandItem>
              <CommandItem onSelect={() => run(() => setTheme('dark'))}>
                <Moon /> {t('themeDark')}
              </CommandItem>
              <CommandItem onSelect={() => run(() => setTheme('system'))}>
                <Laptop /> {t('themeSystem')}
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </CommandMenuContext.Provider>
  )
}
