'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { forgotPassword, resetPassword } from '@/lib/account-api'
import { checkPassword } from '@/lib/br-validators'
import { Button } from '../ui/Button'
import { FormMessage, PasswordField, PasswordPolicy, TextField } from './fields'

type Step = 'email' | 'reset' | 'done'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Recuperar senha em duas etapas. A mensagem após pedir o código é fixa (não
// diz se o e-mail tem conta).
export function RecoverForm() {
  const t = useTranslations('Account.recover')
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const requestCode = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!EMAIL.test(email.trim())) return setError(t('errors.email'))
    setBusy(true)
    const result = await forgotPassword(email.trim())
    setBusy(false)
    if (result.ok) return setStep('reset')
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setError(t('errors.generic'))
  }

  const reset = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!/^\d{6}$/.test(code)) return setError(t('errors.codeFormat'))
    if (!checkPassword(password).ok) return setError(t('errors.password'))
    setBusy(true)
    const result = await resetPassword({
      email: email.trim(),
      code,
      newPassword: password
    })
    setBusy(false)
    if (result.ok) {
      setPassword('')
      setCode('')
      return setStep('done')
    }
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setError(t('errors.code'))
  }

  if (step === 'done') {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage tone="success">{t('done')}</FormMessage>
        <Button href="/conta/entrar" size="lg">
          {t('toLogin')}
        </Button>
      </div>
    )
  }

  if (step === 'email') {
    return (
      <form onSubmit={requestCode} noValidate className="flex flex-col gap-5">
        <TextField
          label={t('email')}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          maxLength={254}
        />
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? t('sending') : t('sendCode')}
        </Button>
        <Link
          href="/conta/entrar"
          className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
        >
          {t('back')}
        </Link>
      </form>
    )
  }

  return (
    <form onSubmit={reset} noValidate className="flex flex-col gap-5">
      <FormMessage tone="info">{t('codeSent')}</FormMessage>
      <TextField
        label={t('code')}
        hint={t('codeHint')}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
      />
      <PasswordField
        label={t('newPassword')}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        maxLength={128}
      />
      <PasswordPolicy checks={checkPassword(password)} />
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t('saving') : t('save')}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          setStep('email')
          setError(null)
        }}
      >
        {t('changeEmail')}
      </Button>
    </form>
  )
}
