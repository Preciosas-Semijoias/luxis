import { getImageProps } from 'next/image'
import type { CSSProperties } from 'react'
import type { PublicCampaignDto, PublicCampaignImageDto } from '@/api/model'
import { ScopedButton } from '@/components/scope/ScopedButton'
import { Container, Section } from '@/components/ui/Container'

// Imagem de campanha so vale se a chave for `campaigns/<uuid>.<ext>` em http(s):
// o backend ja valida no envio, aqui e a segunda trava antes de virar <img>.
const IMAGE_PATH_RE =
  /(?:^|\/)campaigns\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpe?g|png)$/i

export function safeCampaignImageUrl(url: string | null | undefined) {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    if (!IMAGE_PATH_RE.test(parsed.pathname)) return null
    return url
  } catch {
    return null
  }
}

const clampPct = (n: number) => Math.min(100, Math.max(0, Math.round(n)))

export type Img = {
  url: string
  focusX: number
  focusY: number
  /** Altura máxima no aparelho (px), escolhida pela administradora. */
  height?: number
}

const MIN_HEIGHT = 120
const MAX_HEIGHT = 900
const clampHeight = (n: number | undefined) =>
  typeof n === 'number' && Number.isFinite(n)
    ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(n)))
    : undefined

function validImage(image: PublicCampaignImageDto | null): Img | null {
  const url = safeCampaignImageUrl(image?.url)
  return url && image
    ? {
        url,
        focusX: clampPct(image.focusX),
        focusY: clampPct(image.focusY),
        height: clampHeight(image.height)
      }
    : null
}

// <picture> com arte diferente no celular e no desktop (padrao do Next:
// getImageProps). Falta uma das duas: a outra vale para os dois tamanhos.
export function CampaignPicture({
  desktop,
  mobile,
  sizes,
  className
}: {
  desktop: Img | null
  mobile: Img | null
  sizes: string
  className: string
}) {
  const d = desktop ?? mobile
  const m = mobile ?? desktop
  if (!d || !m) return null
  const common = { alt: '', fill: true, sizes, priority: true }
  const {
    props: { srcSet: desktopSet, src: desktopSrc }
  } = getImageProps({ ...common, src: d.url })
  const {
    props: { srcSet: mobileSet, src: mobileSrc, ...imgProps }
  } = getImageProps({ ...common, src: m.url })
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={desktopSet ?? desktopSrc} />
      <source srcSet={mobileSet ?? mobileSrc} />
      {/* eslint-disable-next-line @next/next/no-img-element -- props do next/image */}
      <img
        {...imgProps}
        alt=""
        src={mobileSrc}
        className={className}
        style={
          {
            ...imgProps.style,
            '--fp-m': `${m.focusX}% ${m.focusY}%`,
            '--fp-d': `${d.focusX}% ${d.focusY}%`
          } as CSSProperties
        }
      />
    </picture>
  )
}

/**
 * Cabeçalho: a imagem aparece INTEIRA (sem recorte), reduzida para caber na
 * altura escolhida, centralizada sobre a cor do tema.
 */
export const CONTAIN_CLASS =
  'absolute inset-0 h-full w-full object-contain object-center'

/** Alturas por aparelho (celular abaixo de 640 px, computador a partir dele). */
function heightVars(desktop: Img | null, mobile: Img | null): CSSProperties {
  const d = desktop?.height ?? mobile?.height
  const m = mobile?.height ?? desktop?.height
  return {
    '--h-d': d ? `${d}px` : undefined,
    '--h-m': m ? `${m}px` : undefined
  } as CSSProperties
}

const HEIGHT_CLASS = 'h-[var(--h-m)] sm:h-[var(--h-d)]'

export const PICTURE_CLASS =
  'absolute inset-0 h-full w-full object-cover [object-position:var(--fp-m)] sm:[object-position:var(--fp-d)]'

function TextBlock({
  campaign,
  title,
  lead
}: {
  campaign: PublicCampaignDto
  title: string
  lead: string | undefined
}) {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-4xl font-semibold text-primary sm:text-5xl">
        {title}
      </h1>
      {lead && <p className="max-w-prose text-lg">{lead}</p>}
      {campaign.buttonLabel && (
        <ScopedButton href={`/catalogo?campanha=${campaign.slug}`} size="lg">
          {campaign.buttonLabel}
        </ScopedButton>
      )}
    </div>
  )
}

// Cabecalho das paginas internas durante a campanha. Mais alto que o padrao.
// `fallbackTitle`/`fallbackLead` entram quando a campanha nao tem titulo/frase.
export function CampaignHeader({
  campaign,
  fallbackTitle,
  fallbackLead
}: {
  campaign: PublicCampaignDto
  fallbackTitle: string
  fallbackLead?: string
}) {
  const desktop = validImage(campaign.desktopImage)
  const mobile = validImage(campaign.mobileImage)
  const hasImage = !!(desktop || mobile)
  const title = campaign.title?.trim() || fallbackTitle
  const lead = campaign.subtitle?.trim() || fallbackLead

  if (campaign.headerMode === 'BANNER' && hasImage) {
    return (
      <section aria-label={campaign.name} className="bg-secondary/40">
        <h1 className="sr-only">{campaign.title?.trim() || campaign.name}</h1>
        <div
          data-header-media
          style={heightVars(desktop, mobile)}
          className={`relative mx-auto w-full max-w-[1920px] overflow-hidden ${HEIGHT_CLASS}`}
        >
          <CampaignPicture
            desktop={desktop}
            mobile={mobile}
            sizes="100vw"
            className={CONTAIN_CLASS}
          />
        </div>
        {campaign.buttonLabel && (
          <Container className="flex justify-center py-4">
            <ScopedButton
              href={`/catalogo?campanha=${campaign.slug}`}
              size="lg"
            >
              {campaign.buttonLabel}
            </ScopedButton>
          </Container>
        )}
      </section>
    )
  }

  if (campaign.headerMode === 'HERO' && hasImage) {
    const imageLast = campaign.heroSide === 'RIGHT'
    return (
      <Section
        tone="soft"
        aria-label={campaign.name}
        className="py-8 sm:py-12 lg:py-16"
      >
        <Container className="grid items-center gap-8 lg:grid-cols-2">
          <div
            data-hero-media
            style={heightVars(desktop, mobile)}
            className={`relative w-full overflow-hidden ${HEIGHT_CLASS} ${
              imageLast ? 'lg:order-last' : ''
            }`}
          >
            <CampaignPicture
              desktop={desktop}
              mobile={mobile}
              sizes="(min-width: 1024px) 50vw, 100vw"
              className={CONTAIN_CLASS}
            />
          </div>
          <TextBlock campaign={campaign} title={title} lead={lead} />
        </Container>
      </Section>
    )
  }

  // TEXT, ou BANNER/HERO sem imagem valida.
  return (
    <Section tone="soft" className="py-12 sm:py-16 lg:py-24">
      <Container>
        <TextBlock campaign={campaign} title={title} lead={lead} />
      </Container>
    </Section>
  )
}
