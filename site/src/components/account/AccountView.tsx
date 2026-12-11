'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'
import type { MeProfileDto } from '@/api/model'
import { deleteMe, exportMe, getMe, logout, updateMe } from '@/lib/account-api'
import {
  formatCep,
  formatPhone,
  isValidCep,
  isValidPhone,
  onlyDigits
} from '@/lib/br-validators'
import { Button } from '../ui/Button'
import { FormMessage, TextField } from './fields'
import { useSession } from './SessionProvider'

export const DELETE_WORD = 'EXCLUIR'
export const EXPORT_FILENAME = 'preciosas-meus-dados.json'
const LOGIN_NEXT = '/conta/entrar?next=%2Fconta'
const PROFILE_STEP = '/conta/criar?etapa=perfil&next=%2Fconta'

type Load = 'loading' | 'ready' | 'error'

function formatDate(iso: string | null | undefined) {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('pt-BR')
}

// "Minha conta": exige sessão (sem sessão volta ao login com ?next=/conta).
export function AccountView() {
  const t = useTranslations('Account.area')
  const router = useRouter()
  const { setStatus } = useSession()
  const [load, setLoad] = useState<Load>('loading')
  const [me, setMe] = useState<MeProfileDto | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'error' | 'success'
    text: string
  } | null>(null)

  useEffect(() => {
    let alive = true
    getMe().then((result) => {
      if (!alive) return
      if (result.status === 401) {
        setStatus('anonymous')
        return router.replace(LOGIN_NEXT)
      }
      if (!result.ok || !result.data) return setLoad('error')
      if (result.data.status === 'PENDING_PROFILE') {
        return router.replace(PROFILE_STEP)
      }
      setMe(result.data)
      setLoad('ready')
    })
    return () => {
      alive = false
    }
  }, [router, setStatus])

  if (load === 'loading') {
    return (
      <p role="status" className="text-muted">
        {t('loading')}
      </p>
    )
  }
  if (load === 'error' || !me) {
    return <FormMessage tone="error">{t('loadError')}</FormMessage>
  }

  const signOut = async () => {
    await logout()
    setStatus('anonymous')
    router.replace('/')
  }

  return (
    <div className="flex flex-col gap-10">
      {notice && <FormMessage tone={notice.tone}>{notice.text}</FormMessage>}
      <DataSection me={me} onSaved={setMe} onNotice={setNotice} />
      <ConsentSection me={me} onSaved={setMe} onNotice={setNotice} />
      <ExportSection onNotice={setNotice} />
      <DeleteSection
        onDeleted={() => {
          setStatus('anonymous')
          router.replace('/')
        }}
        onNotice={setNotice}
      />
      <div>
        <Button variant="secondary" size="lg" onClick={signOut}>
          {t('logout')}
        </Button>
      </div>
    </div>
  )
}

type SectionProps = {
  onNotice: (notice: { tone: 'error' | 'success'; text: string } | null) => void
}

function Block({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function DataSection({
  me,
  onSaved,
  onNotice
}: SectionProps & { me: MeProfileDto; onSaved: (me: MeProfileDto) => void }) {
  const t = useTranslations('Account.area')
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me.name ?? '')
  const [phone, setPhone] = useState(formatPhone(me.phone ?? ''))
  const [cep, setCep] = useState(formatCep(me.cep ?? ''))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (name.trim().length < 2) next.name = t('errors.name')
    if (!isValidPhone(phone)) next.phone = t('errors.phone')
    if (!isValidCep(cep)) next.cep = t('errors.cep')
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setBusy(true)
    const result = await updateMe({
      name: name.trim(),
      phone,
      cep: onlyDigits(cep)
    })
    setBusy(false)
    if (result.ok && result.data) {
      onSaved(result.data)
      setEditing(false)
      return onNotice({ tone: 'success', text: t('saved') })
    }
    onNotice({
      tone: 'error',
      text: result.status === 429 ? t('errors.rate') : t('errors.save')
    })
  }

  if (!editing) {
    return (
      <Block title={t('dataTitle')}>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Item label={t('email')} value={me.email} />
          <Item label={t('name')} value={me.name} />
          <Item label={t('phone')} value={me.phone} />
          <Item label={t('cep')} value={me.cep} />
          <Item label={t('cpf')} value={me.cpfMask} />
        </dl>
        <div>
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {t('edit')}
          </Button>
        </div>
      </Block>
    )
  }

  return (
    <Block title={t('dataTitle')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <TextField
          label={t('name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          error={errors.name}
        />
        <TextField
          label={t('phone')}
          value={phone}
          onChange={(e) => setPhone(formatPhone(e.target.value))}
          inputMode="tel"
          autoComplete="tel-national"
          error={errors.phone}
        />
        <TextField
          label={t('cep')}
          value={cep}
          onChange={(e) => setCep(formatCep(e.target.value))}
          inputMode="numeric"
          autoComplete="postal-code"
          error={errors.cep}
        />
        <p className="text-sm text-muted">{t('cpfLocked')}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" disabled={busy}>
            {busy ? t('saving') : t('save')}
          </Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Block>
  )
}

function Item({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-base font-medium">{value || '—'}</dd>
    </div>
  )
}

function ConsentSection({
  me,
  onSaved,
  onNotice
}: SectionProps & { me: MeProfileDto; onSaved: (me: MeProfileDto) => void }) {
  const t = useTranslations('Account.area')
  const [busy, setBusy] = useState(false)
  const accepted = formatDate(me.termsAcceptedAt)
  const marketing = !!me.marketingConsent

  const toggle = async () => {
    setBusy(true)
    const result = await updateMe({ marketingConsent: !marketing })
    setBusy(false)
    if (result.ok && result.data) {
      onSaved(result.data)
      return onNotice({
        tone: 'success',
        text: marketing ? t('marketingRevoked') : t('marketingGranted')
      })
    }
    onNotice({ tone: 'error', text: t('errors.save') })
  }

  return (
    <Block title={t('consentTitle')}>
      <p>
        {accepted
          ? t('termsAcceptedAt', { date: accepted })
          : t('termsAccepted')}
      </p>
      <p>{marketing ? t('marketingOn') : t('marketingOff')}</p>
      <div>
        <Button variant="secondary" onClick={toggle} disabled={busy}>
          {marketing ? t('marketingRevoke') : t('marketingGrant')}
        </Button>
      </div>
    </Block>
  )
}

function ExportSection({ onNotice }: SectionProps) {
  const t = useTranslations('Account.area')
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    const result = await exportMe()
    setBusy(false)
    if (!result.ok) {
      return onNotice({
        tone: 'error',
        text: result.status === 429 ? t('errors.rate') : t('exportError')
      })
    }
    const blob = new Blob([JSON.stringify(result.data, null, 2)], {
      type: 'application/json'
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = EXPORT_FILENAME
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    onNotice({ tone: 'success', text: t('exportDone') })
  }

  return (
    <Block title={t('exportTitle')}>
      <p className="max-w-prose">{t('exportText')}</p>
      <div>
        <Button variant="secondary" onClick={download} disabled={busy}>
          {busy ? t('exporting') : t('export')}
        </Button>
      </div>
    </Block>
  )
}

function DeleteSection({
  onDeleted,
  onNotice
}: SectionProps & { onDeleted: () => void }) {
  const t = useTranslations('Account.area')
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)

  const confirm = async (event: FormEvent) => {
    event.preventDefault()
    if (word !== DELETE_WORD) return
    setBusy(true)
    const result = await deleteMe()
    setBusy(false)
    if (result.ok) return onDeleted()
    onNotice({
      tone: 'error',
      text: result.status === 429 ? t('errors.rate') : t('deleteError')
    })
  }

  return (
    <Block title={t('deleteTitle')}>
      <p className="max-w-prose">{t('deleteText')}</p>
      {!open ? (
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {t('deleteStart')}
          </Button>
        </div>
      ) : (
        <form
          onSubmit={confirm}
          className="flex flex-col gap-4 rounded-md border border-red-800 p-4"
        >
          <TextField
            label={t('deleteLabel', { word: DELETE_WORD })}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={word !== DELETE_WORD || busy}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-red-800 px-6 font-medium text-white hover:bg-red-900 disabled:pointer-events-none disabled:opacity-50"
            >
              {busy ? t('deleting') : t('deleteConfirm')}
            </button>
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false)
                setWord('')
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      )}
    </Block>
  )
}
