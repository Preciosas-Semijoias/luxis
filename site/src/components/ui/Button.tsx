import Link from 'next/link'
import {
  cloneElement,
  type ComponentPropsWithoutRef,
  isValidElement,
  type ReactElement
} from 'react'
import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  secondary: 'bg-secondary text-text hover:bg-secondary-hover',
  ghost: 'bg-transparent text-primary hover:bg-secondary/60'
}

// Todos os tamanhos tem altura minima de 44 px (alvo de toque).
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-4 text-sm',
  md: 'min-h-11 px-6 text-base',
  lg: 'min-h-14 px-8 text-lg'
}

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string
) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors',
    'disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
    className
  )
}

type CommonProps = {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}

type ButtonProps = CommonProps &
  (
    | ({ href: string; asChild?: false } & Omit<
        ComponentPropsWithoutRef<'a'>,
        'href' | 'className'
      >)
    | ({ href?: undefined; asChild?: false } & Omit<
        ComponentPropsWithoutRef<'button'>,
        'className'
      >)
    | {
        asChild: true
        href?: undefined
        // Elemento unico que recebe as classes (ex.: um <a> ou <Link> proprio).
        children: ReactElement<{ className?: string }>
      }
  )

const isExternal = (href: string) => /^(https?:|mailto:|tel:)/.test(href)

export function Button(props: ButtonProps) {
  const { variant = 'primary', size = 'md', className } = props
  const classes = buttonClasses(variant, size, className)

  if (props.asChild) {
    const child = props.children
    if (!isValidElement(child)) return null
    return cloneElement(child, {
      className: cn(classes, child.props.className)
    })
  }

  if (props.href !== undefined) {
    const {
      href,
      variant: _v,
      size: _s,
      className: _c,
      asChild: _a,
      ...rest
    } = props
    if (isExternal(href)) {
      const web = href.startsWith('http')
      return (
        <a
          href={href}
          className={classes}
          {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          {...rest}
        />
      )
    }
    return <Link href={href} className={classes} {...rest} />
  }

  const {
    variant: _v,
    size: _s,
    className: _c,
    asChild: _a,
    href: _h,
    type = 'button',
    ...rest
  } = props
  return <button type={type} className={classes} {...rest} />
}
