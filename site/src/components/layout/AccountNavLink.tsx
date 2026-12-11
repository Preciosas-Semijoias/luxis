'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useSession } from '../account/SessionProvider'

// "Entrar" ou "Minha conta" conforme a sessão. No estado inicial (ainda sem
// resposta de `/auth/session`) mostra só um espaço neutro com a mesma largura,
// para não piscar o item errado nem mexer no layout.
export function AccountNavLink({ className }: { className?: string }) {
  const t = useTranslations('Nav')
  const { status } = useSession()

  if (status === 'unknown') {
    return (
      <span
        aria-hidden="true"
        data-testid="conta-neutro"
        className={`${className ?? ''} invisible`}
      >
        {t('account')}
      </span>
    )
  }

  return status === 'authenticated' ? (
    <Link href="/conta" className={className}>
      {t('account')}
    </Link>
  ) : (
    <Link href="/conta/entrar" className={className}>
      {t('login')}
    </Link>
  )
}
