'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { type FormEvent, type ReactNode, useState } from 'react'
import type { MeUpdateDto } from '@/api/model'
import { consentTexts } from '@/content/legal/consent'
import { updateMe } from '@/lib/account-api'
import {
  formatCep,
  formatCpf,
  formatPhone,
  isValidCep,
  isValidCpf,
  isValidPhone,
  onlyDigits
} from '@/lib/br-validators'
import { Button } from '../ui/Button'
import { CheckboxField, FormMessage, TextField } from './fields'

type Errors = Partial<
  Record<'name' | 'phone' | 'cep' | 'cpf' | 'terms' | 'form', string>
>

export type ProfileInitial = { name?: string; phone?: string; cep?: string }

// Passo de perfil do cadastro: `PATCH /me` com nome, telefone, CEP, CPF e os
// consentimentos (textos de `content/legal/consent.ts`; nada vem pré-marcado).
export function ProfileForm({
  initial,
  onDone,
  onUnauthorized
}: {
  initial?: ProfileInitial
  onDone: () => void
  onUnauthorized: () => void
}) {
  const t = useTranslations('Account.profile')
  const [name, setName] = useState(initial?.name ?? '')
  const [phone, setPhone] = useState(formatPhone(initial?.phone ?? ''))
  const [cep, setCep] = useState(formatCep(initial?.cep ?? ''))
  const [cpf, setCpf] = useState('')
  const [terms, setTerms] = useState<boolean>(consentTexts.terms.defaultChecked)
  const [marketing, setMarketing] = useState<boolean>(
    consentTexts.marketing.defaultChecked
  )
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next: Errors = {}
    if (name.trim().length < 2) next.name = t('errors.name')
    if (!isValidPhone(phone)) next.phone = t('errors.phone')
    if (!isValidCep(cep)) next.cep = t('errors.cep')
    if (!isValidCpf(cpf)) next.cpf = t('errors.cpf')
    if (!terms) next.terms = consentTexts.terms.requiredError
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setBusy(true)
    const dto: MeUpdateDto = {
      name: name.trim(),
      phone,
      cep: onlyDigits(cep),
      cpf: onlyDigits(cpf),
      acceptTerms: true,
      consentVersion: consentTexts.terms.version,
      marketingConsent: marketing
    }
    const result = await updateMe(dto)
    setBusy(false)

    if (result.ok) return onDone()
    if (result.status === 401) return onUnauthorized()
    if (result.network) setErrors({ form: t('errors.network') })
    else if (result.status === 409) setErrors({ form: t('errors.conflict') })
    else if (result.status === 429) setErrors({ form: t('errors.rate') })
    else if (result.status === 400) setErrors({ form: t('errors.invalid') })
    else setErrors({ form: t('errors.generic') })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <TextField
        label={t('name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="name"
        maxLength={120}
        error={errors.name}
      />
      <TextField
        label={t('phone')}
        hint={t('phoneHint')}
        value={phone}
        onChange={(e) => setPhone(formatPhone(e.target.value))}
        inputMode="tel"
        autoComplete="tel-national"
        error={errors.phone}
      />
      <TextField
        label={t('cep')}
        hint={t('cepHint')}
        value={cep}
        onChange={(e) => setCep(formatCep(e.target.value))}
        inputMode="numeric"
        autoComplete="postal-code"
        error={errors.cep}
      />
      <TextField
        label={t('cpf')}
        hint={t('cpfHint')}
        value={cpf}
        onChange={(e) => setCpf(formatCpf(e.target.value))}
        inputMode="numeric"
        autoComplete="off"
        error={errors.cpf}
      />

      <fieldset className="flex flex-col gap-4 border-0 p-0">
        <legend className="mb-2 text-lg font-semibold">
          {t('consentTitle')}
        </legend>
        <CheckboxField
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          label={<ConsentLabel item={consentTexts.terms} />}
          hint={consentTexts.terms.help}
          error={errors.terms}
        />
        <CheckboxField
          checked={marketing}
          onChange={(e) => setMarketing(e.target.checked)}
          label={consentTexts.marketing.label}
          hint={consentTexts.marketing.help}
        />
      </fieldset>

      {errors.form && <FormMessage tone="error">{errors.form}</FormMessage>}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t('saving') : t('submit')}
      </Button>
    </form>
  )
}

// Rótulo do aceite: `{chave}` do texto vira o link para a página legal.
function ConsentLabel({
  item
}: {
  item: {
    label: string
    links: Readonly<Record<string, { text: string; href: string }>>
  }
}) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of item.label.matchAll(/\{(\w+)\}/g)) {
    const link = item.links[match[1]]
    parts.push(item.label.slice(last, match.index))
    if (link) {
      parts.push(
        <Link
          key={match[1]}
          href={link.href}
          target="_blank"
          className="font-medium text-primary underline underline-offset-2"
        >
          {link.text}
        </Link>
      )
    }
    last = (match.index ?? 0) + match[0].length
  }
  parts.push(item.label.slice(last))
  return <>{parts}</>
}
