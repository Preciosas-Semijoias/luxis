'use client'

import { useTranslations } from 'next-intl'
import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  useId,
  useState
} from 'react'
import { cn } from '../ui/cn'

const inputClasses = (invalid: boolean) =>
  cn(
    'min-h-11 w-full rounded-md border bg-surface px-3 text-base text-text',
    'placeholder:text-muted',
    invalid ? 'border-red-800' : 'border-border-strong'
  )

type TextFieldProps = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & {
  label: string
  hint?: string
  error?: string | null
  // Slot à direita do campo (ex.: botão de mostrar senha).
  action?: ReactNode
}

// Campo de texto com rótulo, apoio e erro ligados por aria (alvo >= 44 px).
export function TextField({
  label,
  hint,
  error,
  action,
  className,
  ...input
}: TextFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') ||
    undefined

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-base font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            inputClasses(!!error),
            action ? 'pr-24' : null,
            className
          )}
          {...input}
        />
        {action && (
          <div className="absolute inset-y-0 right-0 flex items-center">
            {action}
          </div>
        )}
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  )
}

// Senha com mostrar/ocultar (botão de 44 px, `aria-pressed`).
export function PasswordField({
  label,
  hint,
  error,
  autoComplete,
  ...input
}: Omit<TextFieldProps, 'type' | 'action'>) {
  const t = useTranslations('Account.fields')
  const [visible, setVisible] = useState(false)
  return (
    <TextField
      {...input}
      label={label}
      hint={hint}
      error={error}
      autoComplete={autoComplete}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      action={
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm font-medium text-primary hover:bg-secondary/60"
        >
          {visible ? t('hidePassword') : t('showPassword')}
        </button>
      }
    />
  )
}

type CheckboxFieldProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'id' | 'type'
> & {
  label: ReactNode
  hint?: string
  error?: string | null
}

// Caixa de marcação com alvo de toque grande (a linha inteira é o rótulo).
export function CheckboxField({
  label,
  hint,
  error,
  ...input
}: CheckboxFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') ||
    undefined
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="mt-0.5 size-6 shrink-0 accent-primary"
          {...input}
        />
        <label htmlFor={id} className="min-h-6 text-base">
          {label}
        </label>
      </div>
      {hint && (
        <p id={hintId} className="pl-9 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="pl-9 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  )
}

// Mensagem de formulário: erros com role=alert, avisos neutros com role=status.
export function FormMessage({
  tone,
  children
}: {
  tone: 'error' | 'info' | 'success'
  children: ReactNode
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-md border px-4 py-3 text-base',
        tone === 'error' && 'border-red-800 bg-red-50 text-red-900',
        tone === 'info' && 'border-border bg-secondary/40 text-text',
        tone === 'success' && 'border-primary bg-secondary/60 text-text'
      )}
    >
      {children}
    </p>
  )
}

// Lista da política de senha: cada regra mostra se já foi atendida (texto, não
// só cor).
export function PasswordPolicy({
  checks
}: {
  checks: {
    length: boolean
    lower: boolean
    upper: boolean
    number: boolean
  }
}) {
  const t = useTranslations('Account.policy')
  const rules = [
    ['length', t('length')],
    ['lower', t('lower')],
    ['upper', t('upper')],
    ['number', t('number')]
  ] as const
  return (
    <div className="text-sm">
      <p className="font-medium">{t('title')}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {rules.map(([key, text]) => (
          <li key={key} className={checks[key] ? 'text-primary' : 'text-muted'}>
            <span aria-hidden="true">{checks[key] ? '✓ ' : '• '}</span>
            {text}
            <span className="sr-only">
              {checks[key] ? t('met') : t('pending')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
