'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import { normalizeCoupon } from '@/lib/cart'
import { Button } from '../ui/Button'

// Mensagem (pt-BR) de uma dica de cupom; kind desconhecido cai no texto do servidor.
export function useCouponHintText() {
  const t = useTranslations('Cart.coupon.hints')
  return (kind: string, fallback = '') =>
    t.has(kind as never) ? t(kind as never) : fallback
}

// "Tenho um cupom": link que abre o campo; com cupom ativo mostra o código com
// o botão de remover. `hintKind` é o motivo de o cupom não valer (se houver).
export function CouponField({
  coupon,
  hintKind,
  hintFallback,
  inactive = false,
  onApply,
  onRemove
}: {
  coupon: string | null
  hintKind: string | null
  hintFallback?: string
  // cupom guardado que o servidor não aplicou (não é mostrado como ativo)
  inactive?: boolean
  onApply: (code: string) => void
  onRemove: () => void
}) {
  const t = useTranslations('Cart.coupon')
  const hintText = useCouponHintText()
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const message = hintKind ? hintText(hintKind, hintFallback) : ''

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const code = normalizeCoupon(draft)
    if (!code) return
    onApply(code)
    setDraft('')
    setOpen(false)
  }

  return (
    <div className="flex flex-col gap-2">
      {coupon ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={inactive ? 'font-medium text-muted' : 'font-medium'}>
            {t(inactive ? 'notApplied' : 'applied', { code: coupon })}
          </p>
          <Button variant="ghost" size="sm" onClick={onRemove}>
            {t('remove')}
          </Button>
        </div>
      ) : open || message ? (
        <form onSubmit={submit} className="flex items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={inputId} className="text-sm font-medium">
              {t('label')}
            </label>
            <input
              id={inputId}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              className="min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base uppercase text-text"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            {t('apply')}
          </Button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center self-start text-sm text-primary underline"
        >
          {t('toggle')}
        </button>
      )}
      {message && (
        <p role="status" className="text-sm text-red-800">
          {message}
        </p>
      )}
    </div>
  )
}
