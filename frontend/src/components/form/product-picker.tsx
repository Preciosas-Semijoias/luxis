'use client'

import { tagOf } from '@/lib/serial'
import { type ReactNode, type Ref, useMemo, useState } from 'react'
import {
  Check,
  ChevronRight,
  Gem,
  ListChecks,
  Minus,
  PackageOpen,
  Plus,
  Search,
  X
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { isSellableStatus } from '@/lib/quality'
import { Thumb as PhotoThumb } from '@/components/ui/thumb'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormatters } from '@/lib/use-formatters'
import { priceRangeLabel } from '@/components/models/model-prices'
import { cn } from '@/lib/utils'
import { normalizeSearch } from './form-combobox'
import { FormInput } from './form-input'
import { useIsFormMobile } from './use-form-layout'

export type PickerItem = {
  id: string
  /** Normalmente o número de série. */
  label: string
  price?: number
}

export type PickerGroup = {
  id: string
  /** Normalmente o modelo. */
  title: string
  /** Ex.: categoria. */
  subtitle?: string
  imageUrl?: string
  items: PickerItem[]
}

/** Lê `"79.90"` ou `{ value: "79.90" }` (a API usa os dois formatos). */
export function readValue(value: unknown): string {
  if (value && typeof value === 'object' && 'value' in value) {
    return String((value as { value: unknown }).value ?? '')
  }
  return value == null ? '' : String(value)
}

export function readPrice(value: unknown): number | undefined {
  const raw = readValue(value)
  if (!raw) return undefined
  const n = Number(raw)
  return Number.isNaN(n) ? undefined : n
}

type ProductLike = {
  id: string
  serialNumber?: unknown
  salePrice?: unknown
  modelId?: string
  status?: string
}
type ModelLike = {
  id?: string
  name?: unknown
  photoUrl?: unknown
}

/** Agrupa peças (formato de estoque/produtos) por modelo. */
export function groupProductsByModel(
  products: ProductLike[] | undefined,
  models: ModelLike[] | undefined,
  unknownModelLabel: string
): PickerGroup[] {
  if (!products) return []
  const modelMap = new Map((models ?? []).map((m) => [m.id, m]))
  const groups = new Map<string, PickerGroup>()
  for (const product of products) {
    // Reservada, com o fornecedor ou perdida nunca é oferecida (o servidor já filtra; aqui é a rede de segurança).
    if (!isSellableStatus(product.status)) continue
    const key = product.modelId ?? 'unknown'
    let group = groups.get(key)
    if (!group) {
      const model = modelMap.get(product.modelId)
      group = {
        id: key,
        title: readValue(model?.name) || unknownModelLabel,
        imageUrl: readValue(model?.photoUrl) || undefined,
        items: []
      }
      groups.set(key, group)
    }
    group.items.push({
      id: product.id,
      label: tagOf(readValue(product.serialNumber)),
      price: readPrice(product.salePrice)
    })
  }
  return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title))
}

/** Menor e maior preço das peças do grupo (null se nenhuma tem preço). */
export function groupPriceRange(
  items: PickerGroup['items']
): { min: number; max: number } | null {
  const prices = items
    .map((i) => i.price)
    .filter((p): p is number => p !== undefined)
  return prices.length
    ? { min: Math.min(...prices), max: Math.max(...prices) }
    : null
}

export function findPickerItems(groups: PickerGroup[], ids: string[]) {
  const wanted = new Set(ids)
  return groups.flatMap((g) =>
    g.items.filter((i) => wanted.has(i.id)).map((item) => ({ group: g, item }))
  )
}

export function sumPrices(groups: PickerGroup[], ids: string[]) {
  return findPickerItems(groups, ids).reduce(
    (total, { item }) => total + (item.price ?? 0),
    0
  )
}

type SelectedProductsListProps = {
  groups: PickerGroup[]
  value: string[]
  onRemove?: (id: string) => void
  showPrices?: boolean
  className?: string
}

/** Peças escolhidas, agrupadas por modelo, com total. */
export function SelectedProductsList({
  groups,
  value,
  onRemove,
  showPrices = true,
  className
}: SelectedProductsListProps) {
  const t = useTranslations('Forms.picker')
  const { currency } = useFormatters()
  const selected = useMemo(() => {
    const wanted = new Set(value)
    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => wanted.has(i.id)) }))
      .filter((g) => g.items.length > 0)
  }, [groups, value])
  if (selected.length === 0) return null
  const total = selected.reduce(
    (sum, g) => sum + g.items.reduce((s, i) => s + (i.price ?? 0), 0),
    0
  )
  const count = selected.reduce((sum, g) => sum + g.items.length, 0)
  return (
    <div
      className={cn('bg-card overflow-hidden rounded-xl border', className)}
      data-slot="selected-products"
    >
      <ul className="divide-y">
        {selected.map((group) => (
          <li key={group.id} className="px-3 py-2.5">
            <div className="mb-1.5 flex items-center gap-2.5">
              <Thumb src={group.imageUrl} alt={group.title} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{group.title}</p>
                {group.subtitle && (
                  <p className="text-muted-foreground truncate text-xs">
                    {group.subtitle}
                  </p>
                )}
              </div>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t('units', { count: group.items.length })}
              </span>
            </div>
            <ul className="flex flex-col">
              {group.items.map((item) => (
                <li
                  key={item.id}
                  className="flex min-h-9 items-center gap-2 pl-[2.6rem] text-sm"
                >
                  <span className="truncate font-mono text-xs tracking-tight">
                    {item.label || t('noSerial')}
                  </span>
                  <span aria-hidden className="divider-dashed min-w-4 flex-1" />
                  {showPrices && item.price !== undefined && (
                    <span className="tabular shrink-0 font-medium">
                      {currency(item.price)}
                    </span>
                  )}
                  {onRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground hover:text-destructive -mr-1 shrink-0"
                      onClick={() => onRemove(item.id)}
                      aria-label={t('remove', { label: item.label })}
                    >
                      <X />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className="bg-muted/40 flex items-center justify-between border-t px-3 py-2.5 text-sm">
        <span className="text-muted-foreground">
          {t('selectedCount', { count })}
        </span>
        {showPrices && (
          <span className="tabular font-semibold">
            {t('total')}: {currency(total)}
          </span>
        )}
      </div>
    </div>
  )
}

function Thumb({
  src,
  alt,
  size
}: {
  src?: string
  alt: string
  size: 'sm' | 'md'
}) {
  const box = size === 'sm' ? 'size-8' : 'size-11'
  if (!src) {
    return (
      <span
        className={cn(
          box,
          'bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-md'
        )}
      >
        <Gem className="size-4" aria-hidden />
      </span>
    )
  }
  return (
    <PhotoThumb
      src={src}
      alt={alt}
      className={cn(box, 'ring-border shrink-0 rounded-md ring-1')}
    />
  )
}

type ProductPickerProps = {
  value: string[]
  onChange: (ids: string[]) => void
  onBlur?: () => void
  groups: PickerGroup[]
  loading?: boolean
  disabled?: boolean
  /** Por que está desabilitado (ex.: "Escolha a revendedora primeiro"). */
  disabledHint?: string
  showPrices?: boolean
  /** Escolha única (ex.: transferência de uma peça): escolher outra troca a anterior. */
  single?: boolean
  /** Título da janela de seleção. */
  title?: string
  description?: string
  /** Texto quando não há nenhuma peça para escolher. */
  emptyText?: string
  id?: string
  name?: string
  ref?: Ref<HTMLButtonElement>
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/**
 * Seleção múltipla de peças em listas grandes: busca por modelo, categoria ou
 * serial, agrupamento por modelo com "selecionar todas", resumo e total.
 * Mostra as escolhidas abaixo do botão (com remover).
 */
export function ProductPicker({
  value,
  onChange,
  onBlur,
  groups,
  loading,
  disabled,
  disabledHint,
  showPrices = true,
  single = false,
  title,
  description,
  emptyText,
  ref,
  ...aria
}: ProductPickerProps) {
  const t = useTranslations('Forms.picker')
  const [open, setOpen] = useState(false)
  const hasSelection = value.length > 0

  const setOpenAndBlur = (next: boolean) => {
    setOpen(next)
    if (!next) onBlur?.()
  }

  return (
    <div className="flex flex-col gap-3" data-slot="product-picker">
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        onClick={() => setOpenAndBlur(true)}
        aria-haspopup="dialog"
        className={cn(
          'group border-input hover:border-primary/60 hover:bg-primary/5 dark:bg-input/20 flex min-h-11 w-full items-center gap-3 rounded-xl border border-dashed px-3.5 py-3 text-left transition-colors outline-none',
          'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3',
          'aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-invalid:ring-3',
          'disabled:hover:border-input disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent'
        )}
        {...aria}
      >
        <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
          {hasSelection ? (
            <ListChecks className="size-4" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {hasSelection
              ? t('editSelection', { count: value.length })
              : t('choose')}
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            {disabled && disabledHint ? disabledHint : t('chooseHint')}
          </span>
        </span>
      </button>

      <SelectedProductsList
        groups={groups}
        value={value}
        showPrices={showPrices}
        onRemove={
          disabled ? undefined : (id) => onChange(value.filter((v) => v !== id))
        }
      />

      <ProductPickerOverlay
        open={open}
        onOpenChange={setOpenAndBlur}
        value={value}
        onChange={onChange}
        groups={groups}
        loading={loading}
        showPrices={showPrices}
        single={single}
        title={title ?? t('title')}
        description={description}
        emptyText={emptyText}
      />
    </div>
  )
}

type OverlayProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string[]
  onChange: (ids: string[]) => void
  groups: PickerGroup[]
  loading?: boolean
  showPrices: boolean
  single?: boolean
  title: string
  description?: string
  emptyText?: string
}

function ProductPickerOverlay(props: OverlayProps) {
  const isMobile = useIsFormMobile()
  const { open, onOpenChange, title, description } = props
  const heading = (
    <>
      {isMobile ? (
        <>
          <SheetTitle className="text-base font-semibold">{title}</SheetTitle>
          <SheetDescription className={cn(!description && 'sr-only')}>
            {description ?? title}
          </SheetDescription>
        </>
      ) : (
        <>
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          <DialogDescription className={cn(!description && 'sr-only')}>
            {description ?? title}
          </DialogDescription>
        </>
      )}
    </>
  )
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="bg-background h-dvh gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none"
        >
          <PickerBody {...props} heading={heading} />
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(50rem,calc(100dvh-3rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onOpenAutoFocus={(event) => {
          // Desktop: já abre pronto para buscar.
          event.preventDefault()
          ;(event.currentTarget as HTMLElement)
            .querySelector<HTMLInputElement>('input[type=search]')
            ?.focus()
        }}
      >
        <PickerBody {...props} heading={heading} />
      </DialogContent>
    </Dialog>
  )
}

function PickerBody({
  onOpenChange,
  value,
  onChange,
  groups,
  loading,
  showPrices,
  single,
  emptyText,
  heading
}: OverlayProps & { heading: ReactNode }) {
  const t = useTranslations('Forms.picker')
  const { currency } = useFormatters()
  const [search, setSearch] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  // Grupo cujos seriais estão abertos (diálogo; no celular, gaveta de baixo).
  const [serialsOf, setSerialsOf] = useState<string | null>(null)
  const selected = useMemo(() => new Set(value), [value])
  const query = normalizeSearch(search)

  const filtered = useMemo(() => {
    return groups
      .map((group) => {
        let items = group.items
        if (query) {
          const groupMatch = normalizeSearch(
            `${group.title} ${group.subtitle ?? ''}`
          ).includes(query)
          if (!groupMatch) {
            items = items.filter((i) =>
              normalizeSearch(i.label).includes(query)
            )
          }
        }
        if (onlySelected) items = items.filter((i) => selected.has(i.id))
        return { ...group, items }
      })
      .filter((g) => g.items.length > 0)
  }, [groups, query, onlySelected, selected])

  const total = sumPrices(groups, value)

  const toggleItem = (id: string) => {
    if (single) {
      // Escolha única: marcar outra peça troca a anterior e fecha os seriais.
      onChange(selected.has(id) ? [] : [id])
      setSerialsOf(null)
      return
    }
    onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id])
  }
  const toggleGroup = (items: PickerItem[]) => {
    const ids = items.map((i) => i.id)
    const all = ids.every((id) => selected.has(id))
    if (all) {
      const remove = new Set(ids)
      onChange(value.filter((v) => !remove.has(v)))
    } else {
      onChange([...new Set([...value, ...ids])])
    }
  }
  const totalItems = groups.reduce((sum, g) => sum + g.items.length, 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">{heading}</div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-mt-1 -mr-2"
          onClick={() => onOpenChange(false)}
          aria-label={t('close')}
        >
          <X />
        </Button>
      </header>
      <div className="flex shrink-0 flex-col gap-2 border-b px-5 pb-3">
        <FormInput
          icon={Search}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          autoFocus={false}
          onKeyDown={(e) => {
            // Enter na busca não envia o formulário de trás.
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
        <div className="flex items-center gap-2 text-xs">
          <FilterChip
            active={!onlySelected}
            onClick={() => setOnlySelected(false)}
          >
            {t('filterAll', { count: totalItems })}
          </FilterChip>
          <FilterChip
            active={onlySelected}
            onClick={() => setOnlySelected(true)}
            disabled={value.length === 0}
          >
            {t('filterSelected', { count: value.length })}
          </FilterChip>
        </div>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 md:px-4">
        {loading ? (
          <div className="flex flex-col gap-2 p-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <EmptyList text={emptyText ?? t('empty')} />
        ) : filtered.length === 0 ? (
          <EmptyList text={t('noResults')} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 p-1 md:grid-cols-3">
            {filtered.map((group) => {
              const groupSelected = group.items.filter((i) =>
                selected.has(i.id)
              ).length
              const total = group.items.length
              const multi = total > 1
              const stepper = multi && !single
              const range = groupPriceRange(group.items)
              const addNext = () => {
                const next = group.items.find((i) => !selected.has(i.id))
                if (next) onChange([...value, next.id])
              }
              const removeLast = () => {
                const last = [...group.items]
                  .reverse()
                  .find((i) => selected.has(i.id))
                if (last) onChange(value.filter((v) => v !== last.id))
              }
              return (
                <li
                  key={group.id}
                  className={cn(
                    'bg-card overflow-hidden rounded-2xl border transition-colors',
                    groupSelected > 0
                      ? 'border-primary ring-primary/30 ring-2'
                      : 'border-border'
                  )}
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!multi) toggleItem(group.items[0].id)
                        else if (single) setSerialsOf(group.id)
                        else if (groupSelected === total)
                          toggleGroup(group.items)
                        else addNext()
                      }}
                      aria-pressed={groupSelected > 0}
                      aria-label={
                        stepper
                          ? t('addOne', { group: group.title })
                          : t('selectGroup', { group: group.title })
                      }
                      className="relative block w-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <PickerImage src={group.imageUrl} alt={group.title} />
                      <span
                        aria-hidden
                        className={cn(
                          'absolute top-2 right-2 flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold shadow-sm transition-colors',
                          groupSelected > 0
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-white/80 bg-black/30 text-transparent'
                        )}
                      >
                        {groupSelected > 0 ? (
                          stepper ? (
                            groupSelected
                          ) : (
                            <Check className="size-4" />
                          )
                        ) : (
                          '·'
                        )}
                      </span>
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {group.title}
                        </p>
                        <p className="text-muted-foreground truncate text-xs">
                          {group.subtitle ? `${group.subtitle} · ` : ''}
                          {t('available', { count: total })}
                        </p>
                        {showPrices && range && (
                          <p className="tabular mt-1 text-sm font-semibold">
                            {priceRangeLabel(range, currency)}
                          </p>
                        )}
                      </div>
                      {multi && (
                        <div className="flex flex-col gap-1.5">
                          {stepper && (
                            <div className="flex items-center justify-between gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                className="max-md:size-10"
                                disabled={groupSelected === 0}
                                onClick={removeLast}
                                aria-label={t('removeOne', {
                                  group: group.title
                                })}
                              >
                                <Minus />
                              </Button>
                              <span className="tabular text-center text-sm font-medium">
                                {groupSelected}/{total}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                className="max-md:size-10"
                                disabled={groupSelected === total}
                                onClick={addNext}
                                aria-label={t('addOne', { group: group.title })}
                              >
                                <Plus />
                              </Button>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setSerialsOf(group.id)}
                            className="text-primary inline-flex min-h-10 items-center justify-center gap-1 text-xs font-medium underline-offset-2 outline-none hover:underline focus-visible:underline md:min-h-0"
                          >
                            {t('serials')}
                            <ChevronRight className="size-3.5" aria-hidden />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <footer className="bg-background flex shrink-0 items-center gap-3 border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {t('selectedCount', { count: value.length })}
          </p>
          {showPrices && (
            <p className="text-muted-foreground tabular text-xs">
              {t('total')}: {currency(total)}
            </p>
          )}
        </div>
        {value.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => onChange([])}
          >
            {t('clear')}
          </Button>
        )}
        <Button type="button" size="lg" onClick={() => onOpenChange(false)}>
          {t('done')}
        </Button>
      </footer>
      <Dialog
        open={serialsOf !== null}
        onOpenChange={(next) => !next && setSerialsOf(null)}
      >
        <DialogContent showCloseButton={false} className="gap-3 sm:max-w-md">
          {(() => {
            const group = groups.find((g) => g.id === serialsOf)
            if (!group) return null
            return (
              <>
                <div className="flex items-center gap-3">
                  <div className="size-14 shrink-0 overflow-hidden rounded-lg">
                    <PickerImage src={group.imageUrl} alt={group.title} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="truncate text-base">
                      {group.title}
                    </DialogTitle>
                    <DialogDescription>
                      {t('serialsDescription', {
                        count: group.items.filter((i) => selected.has(i.id))
                          .length,
                        total: group.items.length
                      })}
                    </DialogDescription>
                  </div>
                </div>
                <ul className="scrollbar-thin -mx-1 flex max-h-[50dvh] flex-col overflow-y-auto">
                  {group.items.map((item) => {
                    const checked = selected.has(item.id)
                    return (
                      <li key={item.id}>
                        <label
                          className={cn(
                            'hover:bg-muted/60 flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm',
                            checked && 'bg-muted/70'
                          )}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleItem(item.id)}
                          />
                          <span className="truncate font-mono text-xs tracking-tight">
                            {item.label || t('noSerial')}
                          </span>
                          <span
                            aria-hidden
                            className="divider-dashed min-w-4 flex-1"
                          />
                          {showPrices && item.price !== undefined && (
                            <span className="tabular shrink-0 font-medium">
                              {currency(item.price)}
                            </span>
                          )}
                        </label>
                      </li>
                    )
                  })}
                </ul>
                <Button
                  type="button"
                  size="lg"
                  className="h-11 w-full md:h-9"
                  onClick={() => setSerialsOf(null)}
                >
                  {t('done')}
                </Button>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Imagem grande do modelo (quadrada), base dos cartões do seletor. */
function PickerImage({ src, alt }: { src?: string; alt: string }) {
  if (!src) {
    return (
      <span className="bg-muted text-muted-foreground flex aspect-square w-full items-center justify-center">
        <Gem className="size-10 opacity-60" aria-hidden />
      </span>
    )
  }
  return <PhotoThumb src={src} alt={alt} className="aspect-square w-full" />
}

function FilterChip({
  active,
  disabled,
  onClick,
  children
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-9 rounded-full border px-3 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40 md:h-7',
        active
          ? 'border-primary/40 bg-primary/10 text-primary dark:text-foreground'
          : 'border-border text-muted-foreground hover:bg-muted'
      )}
    >
      {children}
    </button>
  )
}

function EmptyList({ text }: { text: string }) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-2 py-12 text-center text-sm">
      <PackageOpen className="size-8 opacity-50" aria-hidden />
      {text}
    </div>
  )
}
