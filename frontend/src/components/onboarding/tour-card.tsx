'use client'

import type { Ref } from 'react'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { TourStep } from './tour-steps'

export type TourCardText = {
  title: string
  description: string
  cta?: string
}

export type TourCardLabels = {
  next: string
  previous: string
  skip: string
  start: string
  later: string
  finish: string
  progress: string
  roleLabel: string
  helpHint: string
}

type TourCardProps = {
  step: TourStep
  text: TourCardText
  labels: TourCardLabels
  index: number
  total: number
  /** Bottom sheet no celular; cartão flutuante no desktop. */
  variant: 'sheet' | 'floating'
  titleId: string
  descriptionId: string
  onNext: () => void
  onPrevious: () => void
  onSkip: () => void
  onCta: () => void
  /** Recebe o foco a cada passo (ação primária). */
  primaryRef?: Ref<HTMLButtonElement>
}

function ProgressDots({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex items-center gap-[3px]" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none',
            i === index
              ? 'bg-primary w-4'
              : i < index
                ? 'bg-primary/45 w-1.5'
                : 'bg-muted-foreground/25 w-1.5'
          )}
        />
      ))}
    </div>
  )
}

/** Ilustração dos passos centrados: ícone grande sobre halos concêntricos. */
function Hero({
  icon: Icon,
  tone
}: {
  icon: TourStep['icon']
  tone: 'primary' | 'success'
}) {
  return (
    <div className="relative mx-auto flex size-28 items-center justify-center">
      <span
        className={cn(
          'absolute inset-0 rounded-full opacity-60',
          tone === 'primary'
            ? 'bg-[radial-gradient(circle,var(--primary)_0%,transparent_70%)]'
            : 'bg-[radial-gradient(circle,oklch(0.72_0.17_150)_0%,transparent_70%)]'
        )}
        style={{ filter: 'blur(14px)' }}
      />
      <span
        className={cn(
          'absolute inset-3 rounded-full border',
          tone === 'primary'
            ? 'border-primary/25 bg-primary/10'
            : 'border-emerald-500/25 bg-emerald-500/10'
        )}
      />
      <span
        className={cn(
          'relative flex size-16 items-center justify-center rounded-2xl shadow-lg',
          tone === 'primary'
            ? 'bg-primary text-primary-foreground shadow-primary/30'
            : 'bg-emerald-600 text-white shadow-emerald-600/30'
        )}
      >
        <Icon className="size-8" />
      </span>
    </div>
  )
}

/** Conteúdo do cartão do tour, igual no bottom sheet e no flutuante. */
export function TourCard({
  step,
  text,
  labels,
  index,
  total,
  variant,
  titleId,
  descriptionId,
  onNext,
  onPrevious,
  onSkip,
  onCta,
  primaryRef
}: TourCardProps) {
  const reduceMotion = useReducedMotion()
  const isIntro = step.kind === 'intro'
  const isOutro = step.kind === 'outro'
  const centered = isIntro || isOutro
  const Icon = step.icon

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={step.id}
        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
        transition={{ duration: reduceMotion ? 0 : 0.16 }}
        className={cn(
          'flex flex-col',
          centered ? 'gap-4 text-center' : 'gap-3',
          variant === 'sheet' ? 'p-5 pt-3' : 'p-5'
        )}
      >
        {centered ? (
          <>
            <div className="-mb-1 flex items-center justify-between">
              <span className="text-muted-foreground bg-muted rounded-full px-2.5 py-1 text-xs font-medium">
                {labels.roleLabel}
              </span>
              {isIntro ? null : (
                <span className="text-muted-foreground text-xs tabular-nums">
                  {labels.progress}
                </span>
              )}
            </div>
            <Hero icon={Icon} tone={isOutro ? 'success' : 'primary'} />
            <div className="space-y-2">
              <h2
                id={titleId}
                className="text-2xl font-semibold tracking-tight text-balance"
              >
                {text.title}
              </h2>
              <p
                id={descriptionId}
                className="text-muted-foreground mx-auto max-w-sm text-[0.95rem] leading-relaxed text-pretty"
              >
                {text.description}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5">
              <span className="bg-primary/12 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                <Icon className="size-4" />
              </span>
              <span className="text-muted-foreground text-xs font-medium tabular-nums">
                {labels.progress}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onSkip}
                className="text-muted-foreground ml-auto -mr-2 font-normal"
              >
                {labels.skip}
                <X className="size-3.5 opacity-70" aria-hidden="true" />
              </Button>
            </div>
            <div className="space-y-1.5">
              <h2
                id={titleId}
                className="text-lg leading-snug font-semibold tracking-tight"
              >
                {text.title}
              </h2>
              <p
                id={descriptionId}
                className="text-muted-foreground text-sm leading-relaxed text-pretty"
              >
                {text.description}
              </p>
            </div>
          </>
        )}

        {isIntro && (
          <div className="mt-1 flex flex-col gap-2">
            <Button
              ref={primaryRef}
              type="button"
              size="lg"
              className="h-11 w-full text-[0.95rem]"
              onClick={onNext}
            >
              {labels.start}
              <ArrowRight data-icon="inline-end" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground h-11 w-full font-normal"
              onClick={onSkip}
            >
              {labels.later}
            </Button>
          </div>
        )}

        {isOutro && (
          <div className="mt-1 flex flex-col gap-2">
            {text.cta && (
              <Button
                ref={primaryRef}
                type="button"
                size="lg"
                className="h-11 w-full text-[0.95rem]"
                onClick={onCta}
              >
                {text.cta}
                <ArrowRight data-icon="inline-end" />
              </Button>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-11 flex-1 font-normal"
                onClick={onPrevious}
              >
                <ArrowLeft data-icon="inline-start" />
                {labels.previous}
              </Button>
              <Button
                ref={text.cta ? undefined : primaryRef}
                type="button"
                variant="outline"
                className="h-11 flex-1"
                onClick={onNext}
              >
                <Check data-icon="inline-start" />
                {labels.finish}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">{labels.helpHint}</p>
          </div>
        )}

        {step.kind === 'spot' && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-3">
            <ProgressDots index={index} total={total} />
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                className="md:h-9"
                onClick={onPrevious}
                disabled={index === 0}
              >
                <ArrowLeft data-icon="inline-start" />
                {labels.previous}
              </Button>
              <Button
                ref={primaryRef}
                type="button"
                className="min-w-24 px-4 md:h-9"
                onClick={onNext}
              >
                {labels.next}
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </div>
        )}

        {isIntro && (
          <div className="flex justify-center">
            <ProgressDots index={index} total={total} />
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  )
}
