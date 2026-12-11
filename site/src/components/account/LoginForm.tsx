'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { login, resendCode } from '@/lib/account-api'
import { safeNext } from '@/lib/safe-next'
import { Button } from '../ui/Button'
import { FormMessage, PasswordField, TextField } from './fields'
import { useSession } from './SessionProvider'

// Entrar com e-mail e senha. O erro é sempre o mesmo (não revela se a conta
// existe). `?next=` só vale se for caminho interno (ver `safeNext`).
export function LoginForm() {
  const t = useTranslations('Account.login')
  const router = useRouter()
  const params = useSearchParams()
  const rawNext = params.get('next')
  const next = safeNext(rawNext)
  const { setStatus } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [resent, setResent] = useState(false)

  // "Não recebeu o código?": reenvia o código de confirmação. A resposta é a
  // mesma exista ou não a conta (a mensagem também é neutra).
  const resend = async () => {
    setError(null)
    setResent(false)
    if (!email.trim()) return setError(t('errors.emailForCode'))
    setResending(true)
    const result = await resendCode(email.trim())
    setResending(false)
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setResent(true)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!email.trim() || !password) return setError(t('errors.required'))
    setBusy(true)
    const result = await login({ email: email.trim(), password })
    setBusy(false)
    if (result.ok) {
      setStatus('authenticated')
      return router.replace(next)
    }
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setError(t('errors.invalid'))
  }

  const query = rawNext ? `?next=${encodeURIComponent(next)}` : ''

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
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
      <PasswordField
        label={t('password')}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        maxLength={128}
      />
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {resent && <FormMessage tone="success">{t('codeResent')}</FormMessage>}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t('submitting') : t('submit')}
      </Button>
      <p className="flex flex-col gap-2 text-base">
        <Link
          href="/conta/recuperar"
          className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
        >
          {t('forgot')}
        </Link>
        <button
          type="button"
          onClick={resend}
          disabled={resending}
          className="inline-flex min-h-11 items-center self-start font-medium text-primary underline underline-offset-2"
        >
          {resending ? t('resending') : t('noCode')}
        </button>
        <span>
          {t('noAccount')}{' '}
          <Link
            href={`/conta/criar${query}`}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
          >
            {t('create')}
          </Link>
        </span>
      </p>
    </form>
  )
}
