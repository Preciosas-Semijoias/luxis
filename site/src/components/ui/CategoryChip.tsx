import Link from 'next/link'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from './cn'

const base =
  'inline-flex min-h-11 items-center justify-center rounded-full border px-5 text-sm font-medium transition-colors'
const on = 'border-primary bg-primary text-white'
const off = 'border-border-strong bg-surface text-text hover:bg-secondary'

type ChipProps = { active?: boolean; className?: string }

// Com `href` vira link (aria-current="page" quando ativo, ex.: filtro por URL);
// sem `href` vira botao de alternancia (aria-pressed).
export function CategoryChip(
  props: ChipProps &
    (
      | ({ href: string } & Omit<
          ComponentPropsWithoutRef<'a'>,
          'href' | 'className'
        >)
      | ({ href?: undefined } & Omit<
          ComponentPropsWithoutRef<'button'>,
          'className'
        >)
    )
) {
  const { active = false, className } = props
  const classes = cn(base, active ? on : off, className)

  if (props.href !== undefined) {
    const { href, active: _a, className: _c, ...rest } = props
    return (
      <Link
        href={href}
        className={classes}
        aria-current={active ? 'page' : undefined}
        {...rest}
      />
    )
  }
  const {
    active: _a,
    className: _c,
    href: _h,
    type = 'button',
    ...rest
  } = props
  return (
    <button type={type} className={classes} aria-pressed={active} {...rest} />
  )
}
