import type { ComponentPropsWithoutRef, ElementType } from 'react'
import { cn } from './cn'

type ContainerProps = ComponentPropsWithoutRef<'div'> & { as?: ElementType }

// Largura maxima do site com respiro lateral (390 px primeiro).
export function Container({
  as: Tag = 'div',
  className,
  ...rest
}: ContainerProps) {
  return (
    <Tag
      className={cn(
        'mx-auto w-full max-w-site px-4 sm:px-6 lg:px-8',
        className
      )}
      {...rest}
    />
  )
}

type SectionProps = ComponentPropsWithoutRef<'section'> & {
  // Fundo alternativo para separar blocos visualmente.
  tone?: 'default' | 'soft'
}

// Bloco vertical da pagina; o conteudo vai dentro de um Container.
export function Section({
  tone = 'default',
  className,
  ...rest
}: SectionProps) {
  return (
    <section
      className={cn(
        'py-10 sm:py-14 lg:py-20',
        tone === 'soft' && 'bg-secondary/40',
        className
      )}
      {...rest}
    />
  )
}
