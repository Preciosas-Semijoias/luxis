'use client'

import { useMemo, useState } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, Home, Image as ImageIcon, Megaphone, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import type { CampaignDraftDto, CampaignDto } from '@/api/model'
import { CampaignOffersPanel } from '@/components/campaigns/campaign-offers-panel'
import {
  CampaignPreview,
  type PreviewPage,
  type PreviewImageField
} from '@/components/campaigns/campaign-preview'
import { Slider } from '@/components/ui/slider'
import { useIsFormWide } from '@/components/form/use-form-layout'
import { CampaignWindowDialog } from '@/components/campaigns/campaign-window-dialog'
import { ImageDropzone } from '@/components/campaigns/image-dropzone'
import { PalettePicker } from '@/components/campaigns/palette-picker'
import {
  FormChoiceGroup,
  FormField,
  FormDateTimePicker,
  FormInput,
  FormTextarea,
  FormRow,
  FormShell,
  FormSummary
} from '@/components/form'
import type { Device } from '@/components/catalog/preview/site-chrome'
import { Button } from '@/components/ui/button'
import { campaignErrorMessage } from '@/hooks/use-campaigns'
import {
  type CampaignFormValues,
  campaignToValues,
  draftToValues,
  emptyCampaignValues,
  HEADER_MODES,
  type HeaderMode,
  IMAGE_HEIGHT_MAX,
  IMAGE_HEIGHT_MIN
} from '@/lib/campaigns'
import { useFormatters } from '@/lib/use-formatters'

type Translate = ReturnType<typeof useTranslations<'Campaigns.form'>>

const NO_HTML = /^[^<>]*$/

function buildSchema(t: Translate) {
  const text = (max: number) =>
    z
      .string()
      .trim()
      .max(max, t('errors.tooLong'))
      .regex(NO_HTML, t('errors.noHtml'))
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(1, t('errors.name'))
        .max(120, t('errors.tooLong'))
        .regex(NO_HTML, t('errors.noHtml')),
      startsAt: z.string().min(1, t('errors.startsAt')),
      endsAt: z.string().min(1, t('errors.endsAt')),
      palette: z.string().min(1, t('errors.palette')),
      headerMode: z.enum(['TEXT', 'BANNER', 'HERO']),
      heroSide: z.enum(['LEFT', 'RIGHT', '']),
      title: text(120),
      subtitle: text(200),
      buttonLabel: text(40),
      desktopImageUrl: z.string(),
      desktopFocusX: z.number(),
      desktopFocusY: z.number(),
      mobileImageUrl: z.string(),
      mobileFocusX: z.number(),
      mobileFocusY: z.number(),
      desktopHeight: z
        .number()
        .int()
        .min(IMAGE_HEIGHT_MIN)
        .max(IMAGE_HEIGHT_MAX),
      mobileHeight: z
        .number()
        .int()
        .min(IMAGE_HEIGHT_MIN)
        .max(IMAGE_HEIGHT_MAX),
      homeTitle: text(120),
      homeText: text(500),
      homeDesktopImageUrl: z.string(),
      homeMobileImageUrl: z.string()
    })
    .superRefine((v, ctx) => {
      const add = (path: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: [path], message })
      if (
        v.startsAt &&
        v.endsAt &&
        new Date(v.endsAt).getTime() <= new Date(v.startsAt).getTime()
      ) {
        add('endsAt', t('errors.endsBeforeStart'))
      }
      if (v.headerMode === 'TEXT' && !v.title.trim()) {
        add('title', t('errors.titleRequired'))
      }
      if (v.headerMode === 'BANNER') {
        if (!v.desktopImageUrl) add('desktopImageUrl', t('errors.bannerImage'))
        if (!v.mobileImageUrl) add('mobileImageUrl', t('errors.bannerImage'))
      }
      if (v.headerMode === 'HERO' && !v.heroSide) {
        add('heroSide', t('errors.heroSide'))
      }
    })
}

type ImageFieldProps = {
  form: UseFormReturn<CampaignFormValues>
  name: 'desktop' | 'mobile'
  label: string
  recommendedSize: { width: number; height: number }
  shape: 'wide' | 'portrait'
}

/** Imagem do cabeçalho: URL e ponto de foco moram em campos separados do formulário. */
function HeaderImageField({
  form,
  name,
  label,
  recommendedSize,
  shape
}: ImageFieldProps) {
  const urlKey = `${name}ImageUrl` as const
  const xKey = `${name}FocusX` as const
  const yKey = `${name}FocusY` as const
  const [url, x, y] = form.watch([urlKey, xKey, yKey])
  return (
    <FormField
      control={form.control}
      name={urlKey}
      label={label}
      render={({ field }) => (
        <ImageDropzone
          label={label}
          shape={shape}
          recommendedSize={recommendedSize}
          focusable={false}
          aria-invalid={undefined}
          value={url ? { url, focusX: x, focusY: y } : null}
          onChange={(next) => {
            field.onChange(next?.url ?? '')
            form.setValue(xKey, next?.focusX ?? 50)
            form.setValue(yKey, next?.focusY ?? 50)
          }}
        />
      )}
    />
  )
}

type HeightFieldProps = {
  form: UseFormReturn<CampaignFormValues>
  name: 'desktopHeight' | 'mobileHeight'
  label: string
  hint?: string
  valueLabel: (value: number) => string
}

/** Altura máxima da imagem no site (px): a imagem aparece inteira dentro dela. */
function HeightField({
  form,
  name,
  label,
  hint,
  valueLabel
}: HeightFieldProps) {
  return (
    <FormField
      control={form.control}
      name={name}
      label={label}
      hint={hint}
      render={({ field }) => (
        <div className="flex items-center gap-3">
          <Slider
            min={IMAGE_HEIGHT_MIN}
            max={IMAGE_HEIGHT_MAX}
            step={10}
            value={[field.value]}
            onValueChange={([next]) => field.onChange(next)}
            onBlur={field.onBlur}
            aria-label={label}
          />
          <span className="tabular w-16 shrink-0 text-right text-sm">
            {valueLabel(field.value)}
          </span>
        </div>
      )}
    />
  )
}

type Props = {
  open: boolean
  onClose: () => void
  /** Edição de uma campanha existente. */
  campaign?: CampaignDto | null
  /** Rascunho de "Duplicar" (não salvo): abre preenchido e salva por criação. */
  draft?: CampaignDraftDto | null
  /** Salva; se o servidor recusar (400/409), o erro sobe e aparece no formulário. */
  onSubmit: (values: CampaignFormValues) => Promise<unknown>
}

/**
 * Formulário de campanha (painel lateral): janela, paleta, cabeçalho (texto,
 * banner ou hero) e bloco da home. Monte com `key` diferente a cada abertura.
 */
export function CampaignFormDialog({
  open,
  onClose,
  campaign,
  draft,
  onSubmit
}: Props) {
  const t = useTranslations('Campaigns.form')
  const tRoot = useTranslations('Campaigns')
  const f = useFormatters()
  const [error, setError] = useState<string | null>(null)
  const [windowOpen, setWindowOpen] = useState(false)
  const [device, setDevice] = useState<Device>('desktop')
  const schema = useMemo(() => buildSchema(t), [t])
  const form = useForm<CampaignFormValues>({
    resolver: zodResolver(schema) as never,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: campaign
      ? campaignToValues(campaign)
      : draft
        ? draftToValues(draft)
        : emptyCampaignValues()
  })
  const mode = form.watch('headerMode')

  // Soltar sobre a imagem do previewer troca o campo e volta o foco ao centro.
  const dropOnPreview = (field: PreviewImageField, url: string) => {
    form.setValue(field, url, { shouldDirty: true })
    const focus = field.startsWith('desktop')
      ? (['desktopFocusX', 'desktopFocusY'] as const)
      : field.startsWith('mobile')
        ? (['mobileFocusX', 'mobileFocusY'] as const)
        : null
    if (focus) {
      form.setValue(focus[0], 50)
      form.setValue(focus[1], 50)
    }
  }

  const wide = useIsFormWide()
  const [page, setPage] = useState<PreviewPage>('catalog')
  const previewPanel = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div
          role="group"
          aria-label={tRoot('preview.pageLabel')}
          className="flex gap-2"
        >
          {(['catalog', 'home'] as const).map((pg) => (
            <Button
              key={pg}
              type="button"
              size="sm"
              variant={page === pg ? 'default' : 'outline'}
              aria-pressed={page === pg}
              onClick={() => setPage(pg)}
            >
              {tRoot(`preview.${pg}`)}
            </Button>
          ))}
        </div>
        <div
          role="group"
          aria-label={tRoot('preview.deviceLabel')}
          className="flex gap-2"
        >
          {(['desktop', 'mobile'] as const).map((d) => (
            <Button
              key={d}
              type="button"
              size="sm"
              variant={device === d ? 'default' : 'outline'}
              aria-pressed={device === d}
              onClick={() => setDevice(d)}
            >
              {tRoot(`preview.${d}`)}
            </Button>
          ))}
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{tRoot('preview.hint')}</p>
      <CampaignPreview
        draft={form.watch()}
        device={device}
        page={page}
        onImageDrop={dropOnPreview}
      />
    </div>
  )

  const handleClose = () => {
    setError(null)
    onClose()
  }
  const submit = async (values: CampaignFormValues) => {
    setError(null)
    try {
      await onSubmit(values)
      onClose()
    } catch (e) {
      setError(campaignErrorMessage(e, tRoot('toast.error')))
    }
  }

  return (
    <>
      <FormShell
        variant="sheet"
        open={open}
        onClose={handleClose}
        form={form}
        onSubmit={submit}
        title={campaign ? t('editTitle') : t('createTitle')}
        description={t('description')}
        submitLabel={campaign ? t('save') : t('create')}
        cancelLabel={t('cancel')}
        error={error}
        isSubmitting={form.formState.isSubmitting}
        sidePanel={wide ? previewPanel : undefined}
        sections={[
          {
            id: 'basics',
            title: t('sections.basics'),
            stepLabel: t('short.basics'),
            icon: Megaphone,
            fields: ['name', 'startsAt', 'endsAt', 'palette'],
            content: (
              <>
                <FormField
                  control={form.control}
                  name="name"
                  label={t('name')}
                  required
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      maxLength={120}
                      placeholder={t('namePlaceholder')}
                    />
                  )}
                />
                {campaign ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                    <div>
                      <div className="text-muted-foreground text-xs">
                        {t('window')}
                      </div>
                      <div className="tabular font-medium">
                        {f.dateTime(form.watch('startsAt'))} –{' '}
                        {f.dateTime(form.watch('endsAt'))}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setWindowOpen(true)}
                    >
                      {tRoot('windowDialog.change')}
                    </Button>
                  </div>
                ) : (
                  <FormRow>
                    <FormField
                      control={form.control}
                      name="startsAt"
                      label={t('startsAt')}
                      required
                      render={({ field }) => <FormDateTimePicker {...field} />}
                    />
                    <FormField
                      control={form.control}
                      name="endsAt"
                      label={t('endsAt')}
                      required
                      hint={t('windowHint')}
                      render={({ field }) => <FormDateTimePicker {...field} />}
                    />
                  </FormRow>
                )}
                <FormField
                  control={form.control}
                  name="palette"
                  label={t('palette')}
                  required
                  render={({ field }) => (
                    <PalettePicker
                      value={field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
              </>
            ),
            summary: (
              <FormSummary
                items={[
                  { label: t('name'), value: form.getValues('name') },
                  {
                    label: t('startsAt'),
                    value: f.dateTime(form.getValues('startsAt'))
                  },
                  {
                    label: t('endsAt'),
                    value: f.dateTime(form.getValues('endsAt'))
                  }
                ]}
              />
            )
          },
          {
            id: 'header',
            title: t('sections.header'),
            stepLabel: t('short.header'),
            icon: ImageIcon,
            fields: [
              'headerMode',
              'heroSide',
              'title',
              'subtitle',
              'buttonLabel',
              'desktopImageUrl',
              'mobileImageUrl',
              'desktopHeight',
              'mobileHeight'
            ],
            content: (
              <>
                <FormField
                  control={form.control}
                  name="headerMode"
                  label={t('headerMode')}
                  hint={t(`modeHint.${mode}`)}
                  render={({ field }) => (
                    <FormChoiceGroup<HeaderMode>
                      {...field}
                      options={HEADER_MODES.map((m) => ({
                        value: m,
                        label: tRoot(`modes.${m}`)
                      }))}
                      className="@sm/form:grid-cols-3 @lg/form:grid-cols-3"
                    />
                  )}
                />
                {mode === 'HERO' && (
                  <FormField
                    control={form.control}
                    name="heroSide"
                    label={t('heroSide')}
                    required
                    render={({ field }) => (
                      <FormChoiceGroup
                        {...field}
                        options={[
                          { value: 'LEFT', label: t('sideLeft') },
                          { value: 'RIGHT', label: t('sideRight') }
                        ]}
                        className="@sm/form:grid-cols-2 @lg/form:grid-cols-2"
                      />
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="title"
                  label={t('title')}
                  required={mode === 'TEXT'}
                  optional={mode !== 'TEXT'}
                  render={({ field }) => (
                    <FormInput {...field} maxLength={120} />
                  )}
                />
                {mode !== 'BANNER' && (
                  <FormField
                    control={form.control}
                    name="subtitle"
                    label={t('subtitle')}
                    optional
                    render={({ field }) => (
                      <FormTextarea {...field} maxLength={200} rows={2} />
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="buttonLabel"
                  label={t('buttonLabel')}
                  optional
                  hint={t('buttonHint')}
                  render={({ field }) => (
                    <FormInput {...field} maxLength={40} />
                  )}
                />
                {mode !== 'TEXT' && (
                  <FormRow>
                    <HeaderImageField
                      form={form}
                      name="desktop"
                      label={t('desktopImage')}
                      shape="wide"
                      recommendedSize={{ width: 1200, height: 600 }}
                    />
                    <HeaderImageField
                      form={form}
                      name="mobile"
                      label={t('mobileImage')}
                      shape="portrait"
                      recommendedSize={{ width: 800, height: 800 }}
                    />
                  </FormRow>
                )}
                {mode !== 'TEXT' && (
                  <FormRow>
                    <HeightField
                      form={form}
                      name="desktopHeight"
                      label={t('desktopHeight')}
                      hint={t('heightHint')}
                      valueLabel={(v) => t('heightValue', { value: v })}
                    />
                    <HeightField
                      form={form}
                      name="mobileHeight"
                      label={t('mobileHeight')}
                      valueLabel={(v) => t('heightValue', { value: v })}
                    />
                  </FormRow>
                )}
              </>
            )
          },
          {
            id: 'home',
            title: t('sections.home'),
            stepLabel: t('short.home'),
            icon: Home,
            fields: ['homeTitle', 'homeText'],
            content: (
              <>
                <p className="text-muted-foreground text-sm">{t('homeHint')}</p>
                <FormField
                  control={form.control}
                  name="homeTitle"
                  label={t('homeTitle')}
                  optional
                  render={({ field }) => (
                    <FormInput {...field} maxLength={120} />
                  )}
                />
                <FormField
                  control={form.control}
                  name="homeText"
                  label={t('homeText')}
                  optional
                  render={({ field }) => (
                    <FormTextarea {...field} maxLength={500} />
                  )}
                />
                <FormRow>
                  {(['Desktop', 'Mobile'] as const).map((side) => {
                    const key = `home${side}ImageUrl` as const
                    const url = form.watch(key)
                    const label = t(`home${side}Image`)
                    return (
                      <FormField
                        key={key}
                        control={form.control}
                        name={key}
                        label={label}
                        optional
                        render={({ field }) => (
                          <ImageDropzone
                            label={label}
                            shape="square"
                            focusable={false}
                            recommendedSize={{ width: 1200, height: 1200 }}
                            value={url ? { url, focusX: 50, focusY: 50 } : null}
                            onChange={(next) => field.onChange(next?.url ?? '')}
                          />
                        )}
                      />
                    )
                  })}
                </FormRow>
              </>
            )
          },
          // Em tela larga o previewer fica fixo ao lado (sidePanel); abaixo
          // disso continua como uma etapa do formulário.
          ...(wide
            ? []
            : [
                {
                  id: 'preview',
                  title: t('sections.preview'),
                  stepLabel: t('short.preview'),
                  icon: Eye,
                  fields: [] as never[],
                  // O quadro do aparelho preenche a altura que recebe.
                  content: (
                    <div className="flex h-[34rem] flex-col">
                      {previewPanel}
                    </div>
                  )
                }
              ]),
          ...(campaign
            ? [
                {
                  id: 'offers',
                  title: t('sections.offers'),
                  stepLabel: t('short.offers'),
                  icon: Tag,
                  fields: [] as never[],
                  content: <CampaignOffersPanel campaignId={campaign.id} />
                }
              ]
            : [])
        ]}
      />
      {campaign && windowOpen && (
        <CampaignWindowDialog
          campaign={campaign}
          open
          onClose={() => setWindowOpen(false)}
          onApplied={(updated) => {
            const values = campaignToValues(updated)
            form.setValue('startsAt', values.startsAt)
            form.setValue('endsAt', values.endsAt)
          }}
        />
      )}
    </>
  )
}
