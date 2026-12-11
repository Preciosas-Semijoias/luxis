/** Regras de campanhas no front (espelham o módulo `campaign` do backend). */
import { format } from 'date-fns'
import type {
  CampaignDraftDto,
  CampaignDto,
  CreateCampaignDto,
  GetCampaignPageParams,
  UpdateCampaignDto
} from '@/api/model'

export type CampaignStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED'
export type HeaderMode = 'TEXT' | 'BANNER' | 'HERO'
export type HeroSide = 'LEFT' | 'RIGHT'

export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = [
  'SCHEDULED',
  'ACTIVE',
  'ENDED'
]
/** Filtro da tabela: os estados mais "Arquivadas" (lista à parte no servidor). */
export const CAMPAIGN_FILTERS = [...CAMPAIGN_STATUSES, 'ARCHIVED'] as const
export const HEADER_MODES: readonly HeaderMode[] = ['TEXT', 'BANNER', 'HERO']

/** Cores dos chips de estado (mesmos tokens de badge das outras telas). */
export const campaignStatusClass: Record<CampaignStatus | 'ARCHIVED', string> =
  {
    SCHEDULED: 'bg-badge-1 text-badge-text-1',
    ACTIVE: 'bg-badge-4 text-badge-text-4',
    ENDED: 'bg-badge-3 text-badge-text-3',
    ARCHIVED: 'bg-badge-5 text-badge-text-5'
  }

/** Estado exibido: arquivada tem prioridade sobre a janela. */
export const displayStatus = (
  campaign: Pick<CampaignDto, 'status' | 'archived'>
): CampaignStatus | 'ARCHIVED' =>
  campaign.archived ? 'ARCHIVED' : (campaign.status as CampaignStatus)

export type CampaignFormValues = {
  name: string
  /** `datetime-local` (hora local, "AAAA-MM-DDTHH:mm"). */
  startsAt: string
  endsAt: string
  palette: string
  headerMode: HeaderMode
  /** Só vale no modo HERO. */
  heroSide: HeroSide | ''
  title: string
  subtitle: string
  buttonLabel: string
  desktopImageUrl: string
  desktopFocusX: number
  desktopFocusY: number
  mobileImageUrl: string
  mobileFocusX: number
  mobileFocusY: number
  /** Altura máxima da imagem do cabeçalho no site (px), por aparelho. */
  desktopHeight: number
  mobileHeight: number
  homeTitle: string
  homeText: string
  homeDesktopImageUrl: string
  homeMobileImageUrl: string
}

/** Altura máxima da imagem do cabeçalho no site (px): limites e padrões (iguais aos do backend). */
export const IMAGE_HEIGHT_MIN = 120
export const IMAGE_HEIGHT_MAX = 900
export const DEFAULT_DESKTOP_HEIGHT = 420
export const DEFAULT_MOBILE_HEIGHT = 360

export const emptyCampaignValues = (): CampaignFormValues => ({
  name: '',
  startsAt: '',
  endsAt: '',
  palette: 'padrao',
  headerMode: 'TEXT',
  heroSide: '',
  title: '',
  subtitle: '',
  buttonLabel: '',
  desktopImageUrl: '',
  desktopFocusX: 50,
  desktopFocusY: 50,
  mobileImageUrl: '',
  mobileFocusX: 50,
  mobileFocusY: 50,
  desktopHeight: DEFAULT_DESKTOP_HEIGHT,
  mobileHeight: DEFAULT_MOBILE_HEIGHT,
  homeTitle: '',
  homeText: '',
  homeDesktopImageUrl: '',
  homeMobileImageUrl: ''
})

const toLocalInput = (iso: string | null) =>
  iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : ''
const toIso = (local: string) => new Date(local).toISOString()

type Source = Omit<CampaignDraftDto, 'startsAt' | 'endsAt'> & {
  startsAt: string | null
  endsAt: string | null
}

function fromSource(c: Source): CampaignFormValues {
  return {
    name: c.name,
    startsAt: toLocalInput(c.startsAt),
    endsAt: toLocalInput(c.endsAt),
    palette: c.palette,
    headerMode: c.headerMode as HeaderMode,
    heroSide: (c.heroSide ?? '') as HeroSide | '',
    title: c.title ?? '',
    subtitle: c.subtitle ?? '',
    buttonLabel: c.buttonLabel ?? '',
    desktopImageUrl: c.desktopImageUrl ?? '',
    desktopFocusX: c.desktopFocusX,
    desktopFocusY: c.desktopFocusY,
    mobileImageUrl: c.mobileImageUrl ?? '',
    mobileFocusX: c.mobileFocusX,
    mobileFocusY: c.mobileFocusY,
    desktopHeight: c.desktopHeight,
    mobileHeight: c.mobileHeight,
    homeTitle: c.homeTitle ?? '',
    homeText: c.homeText ?? '',
    homeDesktopImageUrl: c.homeDesktopImageUrl ?? '',
    homeMobileImageUrl: c.homeMobileImageUrl ?? ''
  }
}

export const campaignToValues = (c: CampaignDto): CampaignFormValues =>
  fromSource(c)
/** Rascunho de "Duplicar" (sem datas): abre preenchido e salva por criação. */
export const draftToValues = (d: CampaignDraftDto): CampaignFormValues =>
  fromSource(d)

const orNull = (v: string) => (v.trim() === '' ? null : v.trim())

function body(values: CampaignFormValues) {
  const hero = values.headerMode === 'HERO'
  return {
    name: values.name.trim(),
    startsAt: toIso(values.startsAt),
    endsAt: toIso(values.endsAt),
    palette: values.palette,
    headerMode: values.headerMode,
    heroSide: hero && values.heroSide ? values.heroSide : null,
    title: orNull(values.title),
    subtitle: orNull(values.subtitle),
    buttonLabel: orNull(values.buttonLabel),
    desktopImageUrl: orNull(values.desktopImageUrl),
    desktopFocusX: values.desktopFocusX,
    desktopFocusY: values.desktopFocusY,
    mobileImageUrl: orNull(values.mobileImageUrl),
    mobileFocusX: values.mobileFocusX,
    mobileFocusY: values.mobileFocusY,
    desktopHeight: values.desktopHeight,
    mobileHeight: values.mobileHeight,
    homeTitle: orNull(values.homeTitle),
    homeText: orNull(values.homeText),
    homeDesktopImageUrl: orNull(values.homeDesktopImageUrl),
    homeMobileImageUrl: orNull(values.homeMobileImageUrl)
  }
}

export const toCreateDto = (values: CampaignFormValues): CreateCampaignDto =>
  body(values) as CreateCampaignDto
/**
 * Edição manda tudo (campo vazio vira `null` e limpa no servidor). A janela só
 * vai quando `withWindow`: na edição ela muda pelo diálogo "Alterar janela",
 * que mostra o efeito nas ofertas antes de gravar.
 */
export function toUpdateDto(
  values: CampaignFormValues,
  { withWindow = true }: { withWindow?: boolean } = {}
): UpdateCampaignDto {
  const { startsAt: _s, endsAt: _e, ...rest } = body(values)
  return (withWindow ? body(values) : rest) as UpdateCampaignDto
}

/** Estado da tabela (servidor) em parâmetros da API: busca, estado/arquivadas e página. */
export function toCampaignsPageParams(query: {
  pageIndex: number
  pageSize: number
  columnFilters: { id: string; value: unknown }[]
  globalFilter?: string
}): GetCampaignPageParams {
  const params: GetCampaignPageParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }
  const search = query.globalFilter?.trim()
  if (search) params.q = search.slice(0, 80)
  const value = query.columnFilters.find((e) => e.id === 'status')?.value
  const picked = Array.isArray(value)
    ? value.map(String).find(Boolean)
    : undefined
  if (picked === 'ARCHIVED') params.archived = true
  else if (
    picked &&
    (CAMPAIGN_STATUSES as readonly string[]).includes(picked)
  ) {
    params.status = picked as CampaignStatus
  }
  return params
}

/** Campanha que pode receber ofertas novas: agendada ou ativa e não arquivada. */
export const isLinkable = (c: Pick<CampaignDto, 'status' | 'archived'>) =>
  !c.archived && (c.status === 'ACTIVE' || c.status === 'SCHEDULED')

/** Janela da campanha em `datetime-local` (para preencher as datas de uma oferta). */
export const windowToLocal = (c: Pick<CampaignDto, 'startsAt' | 'endsAt'>) => ({
  startsAt: toLocalInput(c.startsAt),
  endsAt: toLocalInput(c.endsAt)
})

/**
 * Datas de uma oferta ao escolher a campanha: vazias ou fora da janela viram a
 * própria janela; dentro dela, ficam como a pessoa pôs. `null` = não mexe.
 */
export function fitToWindow(
  current: { startsAt: string; endsAt: string },
  campaign: Pick<CampaignDto, 'startsAt' | 'endsAt'>
): { startsAt: string; endsAt: string } | null {
  const w = windowToLocal(campaign)
  const ms = (v: string) => new Date(v).getTime()
  const inside =
    current.startsAt &&
    current.endsAt &&
    ms(current.startsAt) >= ms(w.startsAt) &&
    ms(current.endsAt) <= ms(w.endsAt)
  return inside ? null : w
}

/** Só manda `campaignId` na edição quando mudou (`null` desliga). */
export const campaignPatch = (
  next: string,
  original: string | null | undefined
): { campaignId?: string | null } =>
  next === (original ?? '') ? {} : { campaignId: next || null }
