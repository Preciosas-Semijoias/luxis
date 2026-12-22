'use client'

import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type {
  FieldErrors,
  FieldPath,
  FieldValues,
  UseFormReturn
} from 'react-hook-form'
import { ArrowLeft, ArrowRight, ClipboardCheck, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Form } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { FormSection, FormSectionDivider } from './form-section'
import { FormStepper } from './form-stepper'
import {
  type FormLayout,
  FormLayoutContext,
  useIsFormMobile,
  useIsFormWide
} from './use-form-layout'

export type FormShellSection<T extends FieldValues> = {
  id: string
  title: string
  /** Rótulo curto no indicador de passos (padrão: `title`). */
  stepLabel?: string
  description?: string
  icon?: LucideIcon
  /** Campos validados ao sair do passo (e para achar o passo de um erro). */
  fields?: FieldPath<T>[]
  /** Validação extra da seção. Devolva `true` ou a mensagem de erro. */
  validate?: (values: T) => true | string | Promise<true | string>
  /** Os campos da seção. */
  content: ReactNode
  /** Resumo mostrado no passo de revisão (mobile). */
  summary?: ReactNode
  /** Ação à direita do título da seção. */
  action?: ReactNode
  hidden?: boolean
}

export type FormShellProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  onSubmit: (values: T) => unknown
  sections: FormShellSection<T>[]
  title: ReactNode
  description?: ReactNode
  /**
   * `sheet`: painel lateral no desktop, tela cheia no mobile.
   * `dialog`: janela central no desktop, folha de baixo no mobile (curtos).
   * `page`: dentro da página (rotas de criação), rodapé fixo.
   */
  variant?: 'sheet' | 'dialog' | 'page'
  /** Obrigatório em `sheet`/`dialog`. */
  open?: boolean
  /** Fechar/cancelar. Chamado só depois de confirmar o descarte. */
  onClose: () => void
  submitLabel: string
  /**
   * Segundo botão de envio (ex.: "Adicionar e criar outro"). Passa pela mesma
   * validação do principal; no passo a passo só aparece na revisão.
   */
  secondaryAction?: { label: string; onSubmit: (values: T) => unknown }
  cancelLabel?: string
  /** `auto`: passo a passo no mobile quando há mais de uma seção. */
  wizard?: 'auto' | 'always' | 'never'
  isSubmitting?: boolean
  /** Desabilita o botão de enviar (ex.: falta algo que o formulário não consegue corrigir). */
  submitDisabled?: boolean
  /** Erro do envio (ex.: resposta da API), mostrado acima do rodapé. */
  error?: ReactNode
  /** Resumo no rodapé (ex.: "3 peças · R$ 450,00"). */
  footerSummary?: ReactNode
  /** Sobrescreve a detecção de alterações não salvas. */
  isDirty?: boolean
  /** Pergunta antes de descartar alterações (padrão: sim). */
  confirmDiscard?: boolean
  /** Largura do painel no desktop. */
  size?: 'md' | 'lg'
  /**
   * Como o painel aparece no celular: `drawer` (padrão, folha que sobe de
   * baixo) ou `fullscreen` (tela cheia, para formulários longos ou com
   * seletores que precisam de espaço).
   */
  mobilePresentation?: 'drawer' | 'fullscreen'
  /**
   * Conteúdo fixo ao lado do formulário (ex.: preview ao vivo). Só aparece em
   * `variant="sheet"` a partir de 1024px: o painel ocupa a tela toda, com
   * este conteúdo à esquerda e o formulário à direita. Em telas menores
   * não é renderizado (mostre o mesmo conteúdo numa seção).
   */
  sidePanel?: ReactNode
  className?: string
}

const REVIEW_ID = '__review__'

function valuesDiffer(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)
}

/**
 * Casca única de formulário. Recebe a definição das seções e decide a
 * apresentação: todas as seções num painel (desktop) ou passo a passo com
 * revisão no fim (mobile). Cuida de rodapé fixo, Enter/Esc, confirmação de
 * descarte, foco no primeiro erro e estado de envio. Ver README.md.
 */
export function FormShell<T extends FieldValues>({
  form,
  onSubmit,
  sections,
  title,
  description,
  variant = 'sheet',
  sidePanel,
  open = true,
  onClose,
  submitLabel,
  secondaryAction,
  cancelLabel,
  wizard = 'auto',
  isSubmitting: isSubmittingProp,
  submitDisabled = false,
  error,
  footerSummary,
  isDirty: isDirtyProp,
  confirmDiscard = true,
  size = 'md',
  mobilePresentation = 'drawer',
  className
}: FormShellProps<T>) {
  const t = useTranslations('Forms')
  const isMobile = useIsFormMobile()
  const isWide = useIsFormWide()
  const visible = useMemo(() => sections.filter((s) => !s.hidden), [sections])
  const isWizard =
    wizard === 'always' || (wizard === 'auto' && isMobile && visible.length > 1)
  const steps = useMemo(
    () =>
      isWizard
        ? [
            ...visible.map((s) => ({
              id: s.id,
              label: s.stepLabel ?? s.title,
              icon: s.icon
            })),
            { id: REVIEW_ID, label: t('review'), icon: ClipboardCheck }
          ]
        : [],
    [isWizard, visible, t]
  )
  const [step, setStep] = useState(0)
  const [reached, setReached] = useState(0)
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const isSubmitting = isSubmittingProp ?? form.formState.isSubmitting
  const isReview = isWizard && step === steps.length - 1
  const lastStep = Math.max(steps.length - 1, 0)

  // Reabrir começa do primeiro passo.
  useEffect(() => {
    if (open) {
      setStep(0)
      setReached(0)
      setSectionErrors({})
    }
  }, [open])

  // Se a lista de passos encolher (seção escondida), não sai do intervalo.
  useEffect(() => {
    if (step > lastStep) setStep(lastStep)
  }, [step, lastStep])

  const computeDirty = useCallback(() => {
    if (typeof isDirtyProp === 'boolean') return isDirtyProp
    return valuesDiffer(form.getValues(), form.formState.defaultValues)
  }, [form, isDirtyProp])

  const requestClose = useCallback(() => {
    if (isSubmitting) return
    if (confirmDiscard && computeDirty()) {
      setConfirmOpen(true)
      return
    }
    onClose()
  }, [isSubmitting, confirmDiscard, computeDirty, onClose])

  // Página: avisa o navegador ao sair com alterações não salvas.
  useEffect(() => {
    if (variant !== 'page' || !confirmDiscard) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (computeDirty()) event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [variant, confirmDiscard, computeDirty])

  const focusFirstError = useCallback((sectionId?: string) => {
    // Espera o React aplicar `aria-invalid` antes de procurar.
    window.setTimeout(() => {
      const root = bodyRef.current
      if (!root) return
      const scope =
        (sectionId &&
          root.querySelector<HTMLElement>(
            `[data-form-section="${CSS.escape(sectionId)}"]`
          )) ||
        root
      const target =
        scope.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        scope.querySelector<HTMLElement>('[role="alert"]')
      if (!target) return
      target.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      if (typeof target.focus === 'function') {
        target.focus({ preventScroll: true })
      }
    }, 30)
  }, [])

  const scrollBodyTop = () => {
    bodyRef.current?.scrollTo?.({ top: 0 })
    if (variant === 'page') {
      bodyRef.current?.scrollIntoView?.({ block: 'start' })
    }
  }

  /** Valida um passo. Devolve `true` se pode seguir. */
  const validateSection = useCallback(
    async (section: FormShellSection<T>) => {
      const fieldsOk = section.fields?.length
        ? await form.trigger(section.fields, { shouldFocus: false })
        : true
      let custom: true | string = true
      if (fieldsOk && section.validate) {
        custom = await section.validate(form.getValues())
      }
      setSectionErrors((prev) => {
        const next = { ...prev }
        if (custom === true) delete next[section.id]
        else next[section.id] = custom
        return next
      })
      return fieldsOk && custom === true
    },
    [form]
  )

  const goTo = useCallback(
    async (target: number) => {
      if (target <= step) {
        setStep(target)
        scrollBodyTop()
        return
      }
      for (let i = step; i < target; i++) {
        const section = visible[i]
        if (section && !(await validateSection(section))) {
          setStep(i)
          focusFirstError(section.id)
          return
        }
      }
      setStep(target)
      setReached((r) => Math.max(r, target))
      scrollBodyTop()
    },
    [step, visible, validateSection, focusFirstError]
  )

  const sectionOfError = (errors: FieldErrors<T>) => {
    const keys = Object.keys(errors)
    return visible.find((s) =>
      s.fields?.some((f) =>
        keys.some((k) => k === f || f.startsWith(`${k}.`) || k.startsWith(f))
      )
    )
  }

  const submit = async (handler: (values: T) => unknown = onSubmit) => {
    // Validação extra de todas as seções antes do envio.
    for (const [index, section] of visible.entries()) {
      if (!section.validate) continue
      const result = await section.validate(form.getValues())
      if (result !== true) {
        setSectionErrors((prev) => ({ ...prev, [section.id]: result }))
        if (isWizard) setStep(index)
        focusFirstError(section.id)
        return
      }
    }
    await form.handleSubmit(
      (values) => handler(values),
      (errors) => {
        const section = sectionOfError(errors)
        if (isWizard && section) setStep(visible.indexOf(section))
        focusFirstError(section?.id)
      }
    )()
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Formulários aninhados (ex.: "Novo cliente" dentro da venda) não
    // disparam o envio do formulário de fora.
    event.stopPropagation()
    if (isSubmitting) return
    if (isWizard && !isReview) {
      void goTo(step + 1)
      return
    }
    void submit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || variant !== 'page') return
    // Esc dentro de popovers (portal) não fecha a página.
    if (!event.currentTarget.contains(event.target as Node)) return
    if (event.defaultPrevented) return
    event.preventDefault()
    requestClose()
  }

  const layout: FormLayout = {
    mode: isWizard ? 'wizard' : 'sections',
    columns: isWizard || isMobile ? 1 : 2
  }

  const soloDialog = variant === 'dialog' && visible.length === 1

  const body = (
    <div
      className={cn(
        '@container/form flex flex-col',
        variant === 'page' ? 'gap-7' : 'gap-6'
      )}
    >
      {visible.map((section, index) => {
        const activeInWizard = isWizard && step === index
        const hiddenInWizard = isWizard && !activeInWizard
        return (
          <div
            key={section.id}
            data-form-section={section.id}
            hidden={hiddenInWizard}
            className="flex flex-col gap-6"
          >
            {!isWizard && index > 0 && <FormSectionDivider />}
            <FormSection
              id={`form-section-${section.id}`}
              // Janela curta com uma seção só: o título da janela basta.
              title={soloDialog ? undefined : section.title}
              description={soloDialog ? undefined : section.description}
              // No passo a passo o ícone já está no indicador de etapas.
              icon={soloDialog || isWizard ? undefined : section.icon}
              action={section.action}
              error={sectionErrors[section.id]}
            >
              {section.content}
            </FormSection>
          </div>
        )
      })}
      {isWizard && isReview && (
        <ReviewStep
          sections={visible}
          onEdit={(index) => void goTo(index)}
          footerSummary={footerSummary}
        />
      )}
    </div>
  )

  const primaryLabel =
    isWizard && !isReview ? t('continue') : (submitLabel ?? t('submit'))
  const showBack = isWizard && step > 0

  const secondaryButton = secondaryAction && (!isWizard || isReview) && (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={cn(isMobile && 'w-full')}
      onClick={() => void submit(secondaryAction.onSubmit)}
      disabled={isSubmitting || submitDisabled}
    >
      {secondaryAction.label}
    </Button>
  )

  const footer = (
    <div
      className={cn(
        'flex flex-col gap-3',
        isMobile &&
          variant !== 'dialog' &&
          'pb-[max(0px,env(safe-area-inset-bottom))]'
      )}
    >
      {error && (
        <p
          role="alert"
          className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-3 py-2 text-sm"
        >
          {error}
        </p>
      )}
      {footerSummary && isMobile && !isReview && (
        <div className="text-muted-foreground flex items-center text-sm">
          {footerSummary}
        </div>
      )}
      {isMobile && secondaryButton}
      <div className="flex items-center gap-3">
        {footerSummary && !isMobile && (
          <div className="text-muted-foreground mr-auto min-w-0 truncate text-sm">
            {footerSummary}
          </div>
        )}
        <div
          className={cn(
            'flex gap-2',
            isMobile ? 'w-full' : 'ml-auto shrink-0 items-center'
          )}
        >
          {showBack ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className={cn(isMobile && 'flex-1')}
              onClick={() => void goTo(step - 1)}
              disabled={isSubmitting}
            >
              <ArrowLeft data-icon="inline-start" />
              {t('back')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className={cn(isMobile && 'flex-1')}
              onClick={requestClose}
              disabled={isSubmitting}
            >
              {cancelLabel ?? t('cancel')}
            </Button>
          )}
          {!isMobile && secondaryButton}
          <Button
            type="submit"
            size="lg"
            loading={isSubmitting}
            disabled={submitDisabled}
            className={cn('min-w-28', isMobile && 'flex-[1.4]')}
          >
            {primaryLabel}
            {isWizard && !isReview && <ArrowRight data-icon="inline-end" />}
          </Button>
        </div>
      </div>
    </div>
  )

  const stepper = isWizard ? (
    <FormStepper
      steps={steps}
      current={step}
      reached={reached}
      onStepClick={(index) => void goTo(index)}
    />
  ) : null

  const formProps = {
    noValidate: true,
    onSubmit: handleSubmit,
    onKeyDown: handleKeyDown,
    'data-form-mode': layout.mode
  }

  const discard = (
    <DiscardChangesDialog
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      onDiscard={() => {
        setConfirmOpen(false)
        onClose()
      }}
    />
  )

  const content = (() => {
    if (variant === 'page') {
      return (
        <form
          {...formProps}
          className={cn('flex min-h-full flex-col', className)}
        >
          <div
            ref={bodyRef}
            className="mx-auto flex w-full max-w-3xl flex-1 scroll-mt-16 flex-col gap-5 px-4 pt-5 pb-8 md:px-6 md:pt-8"
          >
            {!isMobile && (
              <header className="flex flex-col gap-1">
                <h2 className="text-xl font-semibold tracking-tight">
                  {title}
                </h2>
                {description && (
                  <p className="text-muted-foreground text-sm">{description}</p>
                )}
              </header>
            )}
            {stepper}
            <div
              className={cn(
                !isMobile && 'bg-card rounded-xl border p-6 shadow-xs'
              )}
            >
              {body}
            </div>
          </div>
          <footer className="bg-background/90 supports-backdrop-filter:bg-background/75 sticky bottom-0 z-20 border-t backdrop-blur">
            <div className="mx-auto w-full max-w-3xl px-4 py-3 md:px-6">
              {footer}
            </div>
          </footer>
          {discard}
        </form>
      )
    }

    const header = (
      <header className="flex shrink-0 items-start gap-3 border-b px-4 pt-5 pb-3 md:px-6 md:py-4">
        <div className="min-w-0 flex-1">
          {variant === 'dialog' && !isMobile ? (
            <>
              <DialogTitle className="text-base font-semibold leading-6">
                {title}
              </DialogTitle>
              {description ? (
                <DialogDescription className="mt-0.5">
                  {description}
                </DialogDescription>
              ) : (
                <DialogDescription className="sr-only">
                  {title}
                </DialogDescription>
              )}
            </>
          ) : (
            <>
              <SheetTitle className="text-base font-semibold leading-6">
                {title}
              </SheetTitle>
              {description ? (
                <SheetDescription className="mt-0.5">
                  {description}
                </SheetDescription>
              ) : (
                <SheetDescription className="sr-only">{title}</SheetDescription>
              )}
            </>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-mt-1 -mr-2 shrink-0"
          onClick={requestClose}
          aria-label={t('close')}
        >
          <X />
        </Button>
      </header>
    )

    const frame = (
      <form
        {...formProps}
        className={cn('flex min-h-0 flex-1 flex-col', className)}
      >
        {header}
        {stepper && (
          <div className="shrink-0 border-b px-4 pt-3 pb-2">{stepper}</div>
        )}
        <div
          ref={bodyRef}
          className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 md:px-6 md:py-5"
        >
          {body}
        </div>
        <footer className="bg-background/95 shrink-0 border-t px-4 py-3 md:px-6">
          {footer}
        </footer>
        {discard}
      </form>
    )

    const guardProps = {
      onEscapeKeyDown: (event: globalThis.KeyboardEvent) => {
        event.preventDefault()
        requestClose()
      },
      onInteractOutside: (event: Event) => {
        event.preventDefault()
        requestClose()
      },
      onOpenAutoFocus: (event: Event) => {
        event.preventDefault()
        const container = event.currentTarget as HTMLElement
        // Desktop: já no primeiro campo. Mobile: sem abrir o teclado nem
        // destacar o botão de fechar; o foco fica no painel.
        const first = isMobile
          ? null
          : bodyRef.current?.querySelector<HTMLElement>(
              'input:not([type=hidden]):not([disabled]), textarea:not([disabled]), button[role=combobox]:not([disabled])'
            )
        ;(first ?? container).focus({ preventScroll: true })
      }
    }

    if (variant === 'dialog' && !isMobile) {
      return (
        <Dialog open={open} onOpenChange={(next) => !next && requestClose()}>
          <DialogContent
            showCloseButton={false}
            className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
            {...guardProps}
          >
            {frame}
          </DialogContent>
        </Dialog>
      )
    }

    const drawerLike =
      variant === 'dialog' || (isMobile && mobilePresentation === 'drawer')
    const withSide = !!sidePanel && variant === 'sheet' && !isMobile && isWide
    return (
      <Sheet open={open} onOpenChange={(next) => !next && requestClose()}>
        <SheetContent
          side={drawerLike ? 'bottom' : 'right'}
          showCloseButton={false}
          className={cn(
            'bg-background gap-0 p-0',
            drawerLike
              ? cn(
                  'max-h-[92dvh] rounded-t-2xl',
                  // Passo a passo: altura fixa para a folha não pular entre etapas.
                  variant !== 'dialog' && 'h-[92dvh]'
                )
              : cn(
                  'h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-none',
                  withSide
                    ? 'flex-row md:data-[side=right]:max-w-none'
                    : size === 'lg'
                      ? 'md:data-[side=right]:max-w-[44rem]'
                      : 'md:data-[side=right]:max-w-[38rem]'
                )
          )}
          {...guardProps}
        >
          {isMobile && drawerLike && (
            <span
              aria-hidden
              className="bg-muted-foreground/30 absolute top-2 left-1/2 z-10 h-1 w-10 -translate-x-1/2 rounded-full"
            />
          )}
          {withSide ? (
            <>
              <aside
                data-testid="form-side-panel"
                className="bg-muted/30 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-6"
              >
                {sidePanel}
              </aside>
              <div
                className={cn(
                  'bg-background flex h-full min-h-0 shrink-0 flex-col border-l',
                  size === 'lg' ? 'w-[44rem]' : 'w-[38rem]'
                )}
              >
                {frame}
              </div>
            </>
          ) : (
            frame
          )}
        </SheetContent>
      </Sheet>
    )
  })()

  return (
    <FormLayoutContext.Provider value={layout}>
      <Form {...form}>{content}</Form>
    </FormLayoutContext.Provider>
  )
}

function ReviewStep<T extends FieldValues>({
  sections,
  onEdit,
  footerSummary
}: {
  sections: FormShellSection<T>[]
  onEdit: (index: number) => void
  footerSummary?: ReactNode
}) {
  const t = useTranslations('Forms')
  return (
    <section
      data-form-section={REVIEW_ID}
      aria-labelledby="form-review-heading"
      className="flex flex-col gap-4"
    >
      <header>
        <h3
          id="form-review-heading"
          className="text-[0.95rem] leading-7 font-semibold tracking-tight"
        >
          {t('reviewTitle')}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t('reviewDescription')}
        </p>
      </header>
      {sections.map((section, index) => {
        const Icon = section.icon
        return (
          <div
            key={section.id}
            className="bg-card rounded-xl border p-4 shadow-xs"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {Icon && <Icon className="text-primary size-4" aria-hidden />}
                <h4 className="truncate text-sm font-semibold">
                  {section.title}
                </h4>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-primary -mr-2"
                onClick={() => onEdit(index)}
                aria-label={t('editSection', { section: section.title })}
              >
                {t('edit')}
              </Button>
            </div>
            <div className="text-sm">
              {section.summary ?? (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
          </div>
        )
      })}
      {footerSummary && (
        <div className="bg-primary/5 border-primary/20 text-foreground flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium">
          {footerSummary}
        </div>
      )}
    </section>
  )
}

export function DiscardChangesDialog({
  open,
  onOpenChange,
  onDiscard
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDiscard: () => void
}) {
  const t = useTranslations('Forms')
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discardTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('discardDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('keepEditing')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onDiscard}>
            {t('discard')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
