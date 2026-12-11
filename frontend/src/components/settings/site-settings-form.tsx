'use client'

import { useEffect, useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import {
  AtSign,
  MessageCircle,
  Radius,
  Store,
  TriangleAlert
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { FormField, FormInput } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  useSiteSettings,
  useUpdateSiteSettings
} from '@/hooks/use-site-settings'
import { useAuthStore } from '@/stores/use-auth-store'

/** Mesmas regras do backend (UpdateSiteSettingsDto). */
export const INSTAGRAM_URL_PATTERN =
  /^https:\/\/(www\.)?instagram\.com(\/[^\s]*)?$/

export type SiteSettingsMessages = {
  adminWhatsapp: string
  instagramUrl: string
  businessName: string
  radiusKm: string
  tieBandKm: string
}

/** WhatsApp provisório de fábrica: pedidos sem revendedora cairiam num número que não existe. */
export const PLACEHOLDER_WHATSAPP = '5500000000000'

/** Inteiro decimal em texto (o campo é texto), dentro de [min, max]. */
function kmField(min: number, max: number, message: string) {
  return z
    .string()
    .trim()
    .regex(/^\d+$/, message)
    .refine((n) => Number(n) >= min && Number(n) <= max, message)
}

export function buildSiteSettingsSchema(messages: SiteSettingsMessages) {
  return z.object({
    adminWhatsapp: z
      .string()
      .trim()
      .regex(/^\d{12,13}$/, messages.adminWhatsapp),
    instagramUrl: z
      .string()
      .trim()
      .regex(INSTAGRAM_URL_PATTERN, messages.instagramUrl),
    businessName: z
      .string()
      .trim()
      .min(2, messages.businessName)
      .max(80, messages.businessName),
    // Campos de texto; viram número ao enviar (`SiteSettingsSubmit`).
    radiusKm: kmField(1, 500, messages.radiusKm),
    tieBandKm: kmField(0, 50, messages.tieBandKm)
  })
}

export type SiteSettingsFormValues = z.infer<
  ReturnType<typeof buildSiteSettingsSchema>
>

/** O que sai do formulário: raio e faixa já como número. */
export type SiteSettingsSubmit = Omit<
  SiteSettingsFormValues,
  'radiusKm' | 'tieBandKm'
> & { radiusKm: number; tieBandKm: number }

const EMPTY: SiteSettingsFormValues = {
  adminWhatsapp: '',
  instagramUrl: '',
  businessName: '',
  radiusKm: '',
  tieBandKm: ''
}

/** Só dígitos: o WhatsApp é guardado sem máscara nem "+". */
const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, 13)

type SiteSettingsFormViewProps = {
  initial: SiteSettingsFormValues
  messages: SiteSettingsMessages
  labels: {
    adminWhatsapp: string
    adminWhatsappHint: string
    adminWhatsappPlaceholder: string
    instagramUrl: string
    instagramUrlHint: string
    businessName: string
    businessNameHint: string
    radiusKm: string
    radiusKmHint: string
    tieBandKm: string
    tieBandKmHint: string
    ordersTitle: string
    placeholderWarning: string
    save: string
    saving: string
  }
  isSaving?: boolean
  onSubmit: (values: SiteSettingsSubmit) => void | Promise<void>
}

/** Formulário puro (sem rede), reutilizado pela página e pelo teste. */
export function SiteSettingsFormView({
  initial,
  messages,
  labels,
  isSaving = false,
  onSubmit
}: SiteSettingsFormViewProps) {
  const schema = useMemo(() => buildSiteSettingsSchema(messages), [messages])
  const form = useForm<SiteSettingsFormValues>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: initial
  })

  // Quando os dados do servidor chegam (ou são salvos), o formulário os reflete.
  useEffect(() => {
    form.reset(initial)
  }, [initial, form])

  const isPlaceholder = form.watch('adminWhatsapp') === PLACEHOLDER_WHATSAPP

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit((values) =>
          onSubmit({
            ...values,
            radiusKm: Number(values.radiusKm),
            tieBandKm: Number(values.tieBandKm)
          })
        )}
        className="space-y-4"
      >
        <FormField
          control={form.control}
          name="adminWhatsapp"
          label={labels.adminWhatsapp}
          hint={labels.adminWhatsappHint}
          required
          render={({ field }) => (
            <FormInput
              {...field}
              icon={MessageCircle}
              prefix="+"
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              placeholder={labels.adminWhatsappPlaceholder}
              onChange={(e) => field.onChange(onlyDigits(e.target.value))}
            />
          )}
        />
        {isPlaceholder && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{labels.placeholderWarning}</span>
          </p>
        )}
        <FormField
          control={form.control}
          name="instagramUrl"
          label={labels.instagramUrl}
          hint={labels.instagramUrlHint}
          required
          render={({ field }) => (
            <FormInput
              {...field}
              icon={AtSign}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://www.instagram.com/sua_loja/"
            />
          )}
        />
        <FormField
          control={form.control}
          name="businessName"
          label={labels.businessName}
          hint={labels.businessNameHint}
          required
          render={({ field }) => (
            <FormInput
              {...field}
              icon={Store}
              autoComplete="organization"
              maxLength={80}
            />
          )}
        />
        <fieldset className="space-y-4 border-t pt-4">
          <legend className="text-sm font-semibold">
            {labels.ordersTitle}
          </legend>
          <FormField
            control={form.control}
            name="radiusKm"
            label={labels.radiusKm}
            hint={labels.radiusKmHint}
            required
            render={({ field }) => (
              <FormInput
                {...field}
                icon={Radius}
                suffix="km"
                type="text"
                inputMode="numeric"
                autoComplete="off"
              />
            )}
          />
          <FormField
            control={form.control}
            name="tieBandKm"
            label={labels.tieBandKm}
            hint={labels.tieBandKmHint}
            required
            render={({ field }) => (
              <FormInput
                {...field}
                suffix="km"
                type="text"
                inputMode="numeric"
                autoComplete="off"
              />
            )}
          />
        </fieldset>
        <Button
          type="submit"
          className="w-full max-md:min-h-11 md:w-auto"
          disabled={isSaving}
        >
          {isSaving ? labels.saving : labels.save}
        </Button>
      </form>
    </Form>
  )
}

/** Tela de configurações do site (ADMIN). */
export function SiteSettingsForm() {
  const t = useTranslations('SiteSettings')
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.user?.role)
  const isAdmin = role === 'ADMIN'
  const { data, isError } = useSiteSettings(isAdmin)
  const update = useUpdateSiteSettings(queryClient)

  const messages = useMemo<SiteSettingsMessages>(
    () => ({
      adminWhatsapp: t('errors.adminWhatsapp'),
      instagramUrl: t('errors.instagramUrl'),
      businessName: t('errors.businessName'),
      radiusKm: t('errors.radiusKm'),
      tieBandKm: t('errors.tieBandKm')
    }),
    [t]
  )

  const initial = useMemo<SiteSettingsFormValues>(
    () =>
      data
        ? {
            adminWhatsapp: data.adminWhatsapp,
            instagramUrl: data.instagramUrl,
            businessName: data.businessName,
            radiusKm: String(data.radiusKm),
            tieBandKm: String(data.tieBandKm)
          }
        : EMPTY,
    [data]
  )

  if (!isAdmin) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-4 p-3 md:p-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <p className="text-muted-foreground text-sm">{t('description')}</p>
        </CardHeader>
        <CardContent>
          {isError ? (
            <p role="alert" className="text-destructive text-sm">
              {t('loadError')}
            </p>
          ) : (
            <SiteSettingsFormView
              initial={initial}
              messages={messages}
              isSaving={update.isPending}
              labels={{
                adminWhatsapp: t('fields.adminWhatsapp'),
                adminWhatsappHint: t('fields.adminWhatsappHint'),
                adminWhatsappPlaceholder: t('fields.adminWhatsappPlaceholder'),
                instagramUrl: t('fields.instagramUrl'),
                instagramUrlHint: t('fields.instagramUrlHint'),
                businessName: t('fields.businessName'),
                businessNameHint: t('fields.businessNameHint'),
                radiusKm: t('fields.radiusKm'),
                radiusKmHint: t('fields.radiusKmHint'),
                tieBandKm: t('fields.tieBandKm'),
                tieBandKmHint: t('fields.tieBandKmHint'),
                ordersTitle: t('ordersTitle'),
                placeholderWarning: t('placeholderWarning'),
                save: t('save'),
                saving: t('saving')
              }}
              onSubmit={async (values) => {
                await update.mutateAsync(values).catch(() => undefined)
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
