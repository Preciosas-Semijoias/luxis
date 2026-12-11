'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  confirmAccount,
  getMe,
  resendCode,
  setSessionHint,
  signUp
} from '@/lib/account-api'
import { checkPassword } from '@/lib/br-validators'
import { safeNext } from '@/lib/safe-next'
import { Button } from '../ui/Button'
import { FormMessage, PasswordField, PasswordPolicy, TextField } from './fields'
import { ProfileForm, type ProfileInitial } from './ProfileForm'
import { useSession } from './SessionProvider'

type Step = 'credentials' | 'code' | 'profile'

const STEPS: Step[] = ['credentials', 'code', 'profile']
export const RESEND_WAIT_SECONDS = 60
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Cadastro em três passos. O progresso vive só no estado do componente: nada
// de senha em sessionStorage/localStorage (a senha some do estado ao confirmar).
export function SignUpFlow() {
  const t = useTranslations('Account.signUp')
  const router = useRouter()
  const params = useSearchParams()
  const next = safeNext(params.get('next'))
  const { status, setStatus } = useSession()

  const startsAtProfile = params.get('etapa') === 'perfil'
  const [step, setStep] = useState<Step>(
    startsAtProfile ? 'profile' : 'credentials'
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const [initial, setInitial] = useState<ProfileInitial | undefined>()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(false)

  // Foco no título do passo novo (leitor de tela anuncia a troca).
  useEffect(() => {
    if (mounted.current) headingRef.current?.focus()
    mounted.current = true
  }, [step])

  // Espera do reenvio.
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const goToLogin = useCallback(() => {
    const target = `/conta/criar?etapa=perfil&next=${encodeURIComponent(next)}`
    router.replace(`/conta/entrar?next=${encodeURIComponent(target)}`)
  }, [next, router])

  // Entrou direto no passo 3 (perfil incompleto): exige sessão e pré-preenche.
  useEffect(() => {
    if (!startsAtProfile) return
    if (status === 'anonymous') {
      goToLogin()
      return
    }
    if (status !== 'authenticated') return
    getMe().then((result) => {
      if (!result.ok || !result.data) return
      if (result.data.status === 'ACTIVE') {
        router.replace(next)
        return
      }
      setInitial({
        name: result.data.name,
        phone: result.data.phone,
        cep: result.data.cep
      })
    })
  }, [startsAtProfile, status, goToLogin, next, router])

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!EMAIL.test(email.trim())) return setError(t('errors.email'))
    if (!checkPassword(password).ok) return setError(t('errors.password'))
    setBusy(true)
    const result = await signUp({ email: email.trim(), password })
    setBusy(false)
    if (result.ok) {
      setNotice(t('codeSent'))
      setWait(RESEND_WAIT_SECONDS)
      return setStep('code')
    }
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    if (result.status === 400) return setError(t('errors.password'))
    setError(t('errors.generic'))
  }

  const submitCode = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!/^\d{6}$/.test(code)) return setError(t('errors.codeFormat'))
    setBusy(true)
    const result = await confirmAccount({
      email: email.trim(),
      code,
      password
    })
    setBusy(false)
    if (result.ok) {
      const opened =
        (result.data as { authenticated?: boolean } | null)?.authenticated ===
        true
      setPassword('')
      setCode('')
      if (!opened) {
        return router.replace(
          `/conta/entrar?next=${encodeURIComponent(`/conta/criar?etapa=perfil&next=${next}`)}`
        )
      }
      setSessionHint(true)
      setStatus('authenticated')
      setNotice(null)
      return setStep('profile')
    }
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setError(t('errors.code'))
  }

  const resend = async () => {
    setError(null)
    setBusy(true)
    const result = await resendCode(email.trim())
    setBusy(false)
    if (result.network) return setError(t('errors.network'))
    if (result.status === 429) return setError(t('errors.rate'))
    setNotice(t('codeResent'))
    setWait(RESEND_WAIT_SECONDS)
  }

  const index = STEPS.indexOf(step)
  const checks = checkPassword(password)

  return (
    <div className="flex flex-col gap-6">
      <ol aria-label={t('progressLabel')} className="flex gap-2 text-sm">
        {STEPS.map((key, i) => (
          <li
            key={key}
            aria-current={i === index ? 'step' : undefined}
            className={
              i === index
                ? 'flex-1 border-t-4 border-primary pt-1 font-semibold text-primary'
                : i < index
                  ? 'flex-1 border-t-4 border-primary/50 pt-1 text-muted'
                  : 'flex-1 border-t-4 border-border pt-1 text-muted'
            }
          >
            {t('progressStep', { number: i + 1 })}: {t(`steps.${key}`)}
          </li>
        ))}
      </ol>

      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold outline-none"
      >
        {t(`titles.${step}`)}
      </h2>

      {step === 'credentials' && (
        <form
          onSubmit={submitCredentials}
          noValidate
          className="flex flex-col gap-5"
        >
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
            autoComplete="new-password"
            maxLength={128}
          />
          <PasswordPolicy checks={checks} />
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? t('sending') : t('continue')}
          </Button>
          <p className="text-base">
            {t('haveAccount')}{' '}
            <Link
              href={`/conta/entrar?next=${encodeURIComponent(next)}`}
              className="font-medium text-primary underline underline-offset-2"
            >
              {t('login')}
            </Link>
          </p>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={submitCode} noValidate className="flex flex-col gap-5">
          {notice && <FormMessage tone="info">{notice}</FormMessage>}
          <TextField
            label={t('code')}
            hint={t('codeHint')}
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
            }
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
          />
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? t('confirming') : t('confirm')}
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              disabled={busy || wait > 0}
              onClick={resend}
            >
              {wait > 0 ? t('resendWait', { seconds: wait }) : t('resend')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setStep('credentials')
                setError(null)
                setNotice(null)
              }}
            >
              {t('changeEmail')}
            </Button>
          </div>
        </form>
      )}

      {step === 'profile' && (
        <ProfileForm
          key={initial ? 'preenchido' : 'vazio'}
          initial={initial}
          onDone={() => router.replace(next)}
          onUnauthorized={goToLogin}
        />
      )}
    </div>
  )
}
