'use client'

import type { ReactNode } from 'react'
import { ArrowRight, ChevronDown, ChevronUp, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import type { DataTableAction } from '@/components/data-table/data-table-context-menu'

/**
 * Peças do painel de detalhes, aberto por cima da página (gaveta no
 * mobile). Cabeçalho e rodapé ficam fixos; só o miolo rola.
 */
export function DetailPanel({
  className,
  children
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      {children}
    </div>
  )
}

export function DetailHeader({
  overline,
  title,
  subtitle,
  actions,
  onClose,
  onPrevious,
  onNext
}: {
  overline?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  onClose?: () => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const t = useTranslations('DataTable')
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        {overline && (
          <p className="text-muted-foreground truncate text-[11px] font-semibold tracking-wider uppercase">
            {overline}
          </p>
        )}
        <h2 className="truncate text-xl font-semibold tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-muted-foreground mt-0.5 truncate text-sm">
            {subtitle}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        {(onPrevious || onNext) && (
          <div className="hidden items-center md:flex">
            <IconAction
              label={t('previousRecord')}
              shortcut="K"
              onClick={onPrevious}
              disabled={!onPrevious}
            >
              <ChevronUp />
            </IconAction>
            <IconAction
              label={t('nextRecord')}
              shortcut="J"
              onClick={onNext}
              disabled={!onNext}
            >
              <ChevronDown />
            </IconAction>
          </div>
        )}
        {onClose && (
          <IconAction label={t('close')} shortcut="Esc" onClick={onClose}>
            <X />
          </IconAction>
        )}
      </div>
    </div>
  )
}

export function IconAction({
  label,
  shortcut,
  children,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; shortcut?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={label}
          className={cn('rounded-full', className)}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <span className="ml-2 opacity-60">{shortcut}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

export function DetailStats({
  items,
  className
}: {
  items: { label: ReactNode; value: ReactNode }[]
  className?: string
}) {
  return (
    <dl
      className={cn(
        'grid gap-3 px-5 pb-4',
        items.length >= 4
          ? 'grid-cols-4'
          : items.length === 3
            ? 'grid-cols-3'
            : 'grid-cols-2',
        className
      )}
    >
      {items.map((item, index) => (
        <div key={index} className="min-w-0">
          <dt className="text-muted-foreground truncate text-[10px] font-semibold tracking-wider uppercase">
            {item.label}
          </dt>
          <dd className="text-sm leading-snug font-medium tabular wrap-break-word">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function DetailDivider({ className }: { className?: string }) {
  return <div className={cn('divider-dashed mx-5 my-1 shrink-0', className)} />
}

export function DetailBody({
  className,
  children
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-3',
        className
      )}
    >
      {children}
    </div>
  )
}

export function DetailSection({
  title,
  aside,
  children,
  className
}: {
  title?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('py-2', className)}>
      {(title || aside) && (
        <div className="text-muted-foreground mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider uppercase">
          <span>{title}</span>
          {aside && <span className="flex gap-6">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

export function DetailList({ children }: { children: ReactNode }) {
  return <ul className="divide-y">{children}</ul>
}

export function DetailListItem({
  leading,
  title,
  subtitle,
  quantity,
  value,
  onClick
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  quantity?: ReactNode
  value?: ReactNode
  onClick?: () => void
}) {
  const Comp = onClick ? 'button' : 'div'
  return (
    <li>
      <Comp
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        className={cn(
          'flex w-full items-start gap-3 py-2.5 text-left',
          onClick && 'hover:bg-muted/50 -mx-2 rounded-md px-2'
        )}
      >
        {leading}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          {subtitle && (
            <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
              {subtitle}
            </div>
          )}
        </div>
        {quantity != null && (
          <span className="text-muted-foreground pt-0.5 text-xs tabular">
            ×{quantity}
          </span>
        )}
        {value != null && (
          <span className="min-w-16 text-right text-sm font-medium tabular">
            {value}
          </span>
        )}
      </Comp>
    </li>
  )
}

export function DetailField({
  label,
  value,
  className
}: {
  label: ReactNode
  value: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 py-1.5 text-sm',
        className
      )}
    >
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="min-w-0 text-right font-medium break-words">
        {value}
      </span>
    </div>
  )
}

export function DetailFooter({
  className,
  children
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('shrink-0 space-y-3 px-5 pt-2 pb-5', className)}>
      {children}
    </div>
  )
}

export function DetailRow({
  label,
  value,
  tone
}: {
  label: ReactNode
  value: ReactNode
  tone?: 'positive' | 'negative' | 'accent'
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          'tabular',
          tone === 'positive' && 'text-text-success',
          tone === 'negative' && 'text-text-destructive',
          tone === 'accent' && 'text-primary'
        )}
      >
        {value}
      </span>
    </div>
  )
}

export function DetailTotal({
  label,
  value,
  currency
}: {
  label: ReactNode
  value: ReactNode
  currency?: string
}) {
  return (
    <div className="flex items-end justify-between border-t-2 border-foreground/10 pt-3">
      <span className="text-muted-foreground pb-1 text-[11px] font-semibold tracking-wider uppercase">
        {label}
      </span>
      <span className="flex items-baseline gap-1.5">
        {currency && (
          <span className="text-muted-foreground text-sm">{currency}</span>
        )}
        <span className="text-3xl font-bold tracking-tight tabular">
          {value}
        </span>
      </span>
    </div>
  )
}

const stampTones = {
  danger: 'border-text-destructive text-text-destructive',
  warning: 'border-badge-text-5 text-badge-text-5',
  success: 'border-text-success text-text-success',
  info: 'border-badge-text-3 text-badge-text-3',
  neutral: 'border-muted-foreground text-muted-foreground'
} as const

/** Carimbo de status (ex.: "PENDENTE") com descrição curta ao lado. */
export function DetailStamp({
  tone = 'neutral',
  label,
  description
}: {
  tone?: keyof typeof stampTones
  label: ReactNode
  description?: ReactNode
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          '-rotate-3 rounded-[4px] border-2 px-2 py-0.5 text-[11px] font-black tracking-widest uppercase',
          stampTones[tone]
        )}
      >
        {label}
      </span>
      {description && (
        <span className="text-muted-foreground truncate text-xs">
          {description}
        </span>
      )}
    </div>
  )
}

/**
 * Converte as ações da linha em botões: as secundárias em grade e a marcada
 * como `primary` em um botão largo ao final.
 */
export function DetailActions({ actions }: { actions: DataTableAction[] }) {
  const primary = actions.find((action) => action.primary && !action.disabled)
  const secondary = actions.filter((action) => action !== primary)
  if (actions.length === 0) return null

  return (
    <div className="space-y-2">
      {secondary.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-2">
          {secondary.map((action) => {
            const Icon = action.icon
            return (
              <Button
                key={action.id}
                variant="outline"
                size="sm"
                disabled={action.disabled}
                onClick={action.onSelect}
                className={cn(
                  'h-9 min-w-0 rounded-lg',
                  action.destructive &&
                    'text-text-destructive hover:text-text-destructive'
                )}
              >
                {Icon && <Icon />}
                <span className="truncate">{action.label}</span>
              </Button>
            )
          })}
        </div>
      )}
      {primary && (
        <Button
          className="h-11 w-full rounded-full text-sm"
          onClick={primary.onSelect}
        >
          {primary.label}
          <ArrowRight />
        </Button>
      )}
    </div>
  )
}
