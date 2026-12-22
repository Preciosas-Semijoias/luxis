'use client'

import { type ReactNode, type Ref, useMemo, useState } from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { Check, ChevronsUpDown, Plus, Search } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { formTriggerClass } from './form-input'

export type ComboboxOption = {
  value: string
  label: string
  /** Segunda linha (ex.: telefone, modelo). Também entra na busca. */
  description?: string
  /** Termos extras para a busca. */
  keywords?: string[]
  disabled?: boolean
}

/** Busca sem diferenciar maiúsculas nem acentos ("julia" acha "Júlia"). */
export function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

const MAX_RESULTS = 80

type FormComboboxProps = {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  options: ComboboxOption[]
  placeholder: string
  searchPlaceholder?: string
  emptyText?: string
  loading?: boolean
  disabled?: boolean
  icon?: LucideIcon
  /** Item fixo no fim da lista, ex.: "Criar novo cliente". Recebe o texto buscado. */
  createAction?: { label: string; onSelect: (search: string) => void }
  /** Texto do gatilho quando o valor não está nas opções (ainda carregando). */
  fallbackLabel?: string
  id?: string
  name?: string
  ref?: Ref<HTMLButtonElement>
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  className?: string
  /** Conteúdo extra no fim da lista. */
  footer?: ReactNode
  /**
   * Busca no servidor: recebe o texto digitado e as `options` já chegam
   * filtradas (a lista não filtra de novo).
   */
  onSearchChange?: (term: string) => void
}

/**
 * Seleção única com busca (clientes, revendedoras, fornecedores, peças).
 * Pode ir direto como `render` do `FormField`.
 */
export function FormCombobox({
  value,
  onChange,
  onBlur,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  loading,
  disabled,
  icon: Icon,
  createAction,
  fallbackLabel,
  className,
  footer,
  onSearchChange,
  ref,
  ...aria
}: FormComboboxProps) {
  const t = useTranslations('Forms')
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const selected = options.find((o) => o.value === value)

  const results = useMemo(() => {
    const query = normalizeSearch(search)
    if (!query || onSearchChange) return options
    return options.filter((o) =>
      normalizeSearch(
        [o.label, o.description, ...(o.keywords ?? [])].join(' ')
      ).includes(query)
    )
  }, [options, search, onSearchChange])
  const visible = results.slice(0, MAX_RESULTS)

  const label = selected?.label ?? (value ? fallbackLabel : undefined)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setSearch('')
          onSearchChange?.('')
          onBlur?.()
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={ref}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          disabled={disabled}
          className={cn(formTriggerClass, className)}
          {...aria}
          data-slot="form-combobox"
        >
          {Icon && (
            <Icon className="text-muted-foreground size-4" aria-hidden />
          )}
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              !label && 'text-muted-foreground'
            )}
          >
            {label || placeholder}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) max-w-[calc(100vw-2rem)] min-w-64 p-0"
        onOpenAutoFocus={(e) => {
          // Foca a busca (o cmdk faz isso no input), sem rolar a página.
          e.preventDefault()
          const input = (e.currentTarget as HTMLElement).querySelector('input')
          input?.focus({ preventScroll: true })
        }}
      >
        <CommandPrimitive shouldFilter={false} className="flex flex-col">
          <div className="border-b p-1.5">
            <div className="bg-muted/50 flex h-11 items-center gap-2 rounded-md px-2.5 md:h-9">
              <Search className="text-muted-foreground size-4 shrink-0" />
              <CommandPrimitive.Input
                value={search}
                onValueChange={(term) => {
                  setSearch(term)
                  onSearchChange?.(term)
                }}
                placeholder={searchPlaceholder ?? t('search')}
                className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm"
              />
            </div>
          </div>
          <CommandPrimitive.List className="scrollbar-thin max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain p-1">
            {loading ? (
              <div className="space-y-1.5 p-1.5">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-3/4" />
              </div>
            ) : (
              visible.length === 0 && (
                <p className="text-muted-foreground px-3 py-6 text-center text-sm">
                  {emptyText ?? t('noResults')}
                </p>
              )
            )}
            {!loading &&
              visible.map((option) => {
                const isSelected = option.value === value
                return (
                  <CommandPrimitive.Item
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                    onSelect={() => {
                      onChange(option.value)
                      setOpen(false)
                      setSearch('')
                    }}
                    className="data-[selected=true]:bg-muted flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 md:min-h-9"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description && (
                        <span className="text-muted-foreground block truncate text-xs">
                          {option.description}
                        </span>
                      )}
                    </span>
                    <Check
                      className={cn(
                        'text-primary size-4 shrink-0',
                        !isSelected && 'invisible'
                      )}
                      aria-hidden
                    />
                  </CommandPrimitive.Item>
                )
              })}
            {!loading && results.length > MAX_RESULTS && (
              <p className="text-muted-foreground px-3 py-2 text-xs">
                {t('refineSearch', { count: results.length - MAX_RESULTS })}
              </p>
            )}
            {createAction && (
              <CommandPrimitive.Item
                value="__create__"
                onSelect={() => {
                  setOpen(false)
                  setSearch('')
                  onSearchChange?.('')
                  createAction.onSelect(search.trim())
                }}
                className="text-primary data-[selected=true]:bg-primary/10 mt-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-t px-2.5 py-1.5 text-sm font-medium outline-none md:min-h-9"
              >
                <Plus className="size-4" aria-hidden />
                {createAction.label}
              </CommandPrimitive.Item>
            )}
            {footer}
          </CommandPrimitive.List>
        </CommandPrimitive>
      </PopoverContent>
    </Popover>
  )
}
