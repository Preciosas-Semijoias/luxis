import { BadRequestException } from '@nestjs/common'
import type {
  CreateCampaignDto,
  UpdateCampaignDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import {
  type CampaignWrite,
  HeaderMode,
  HeroSide
} from '@/modules/campaign/domain/campaign.types'
import { PALETTE_KEYS } from '@/modules/campaign/domain/palettes'

const bad = (msg: string): never => {
  throw new BadRequestException(msg)
}

/** Texto opcional: vazio vira nulo; `<` e `>` são recusados (nada de HTML). */
function text(v: string | null | undefined, field: string): string | null {
  if (v === undefined || v === null) return null
  const t = v.trim()
  if (t === '') return null
  if (/[<>]/.test(t)) bad(`${field}: o texto não pode conter < ou >.`)
  return t
}

function focus(v: number | undefined, fallback: number): number {
  const n = v ?? fallback
  if (!Number.isInteger(n) || n < 0 || n > 100)
    bad('O foco deve ser um número inteiro de 0 a 100.')
  return n
}

export const IMAGE_HEIGHT_MIN = 120
export const IMAGE_HEIGHT_MAX = 900
export const DEFAULT_DESKTOP_HEIGHT = 420
export const DEFAULT_MOBILE_HEIGHT = 360

function height(v: number | undefined, fallback: number): number {
  const n = v ?? fallback
  if (!Number.isInteger(n) || n < IMAGE_HEIGHT_MIN || n > IMAGE_HEIGHT_MAX)
    bad(
      `A altura da imagem deve ser um número inteiro de ${IMAGE_HEIGHT_MIN} a ${IMAGE_HEIGHT_MAX} px.`
    )
  return n
}

/**
 * Junta o que veio com o estado atual (edição parcial: `undefined` mantém,
 * `null` limpa) e valida as regras da campanha. Devolve o registro completo
 * pronto para gravar. Lança 400 em português.
 */
export function normalizeCampaign(
  input: CreateCampaignDto | UpdateCampaignDto,
  base?: CampaignWrite
): CampaignWrite {
  const pick = <K extends keyof CampaignWrite>(
    key: K,
    fallback: CampaignWrite[K]
  ): CampaignWrite[K] =>
    ((input as Partial<CampaignWrite>)[key] !== undefined
      ? (input as Partial<CampaignWrite>)[key]
      : base
        ? base[key]
        : fallback) as CampaignWrite[K]

  const name = (pick('name', '') as string).trim()
  if (!name) bad('O nome é obrigatório.')
  if (/[<>]/.test(name)) bad('Nome: o texto não pode conter < ou >.')

  const startsAt = pick('startsAt', undefined as never) as Date
  const endsAt = pick('endsAt', undefined as never) as Date
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime()))
    bad('Data de início inválida.')
  if (!(endsAt instanceof Date) || Number.isNaN(endsAt.getTime()))
    bad('Data de término inválida.')
  if (endsAt.getTime() <= startsAt.getTime())
    bad('O término deve ser depois do início.')

  const palette = pick('palette', '') as string
  if (!(PALETTE_KEYS as readonly string[]).includes(palette))
    bad('Paleta inválida.')

  const headerMode = pick('headerMode', undefined as never) as HeaderMode
  if (!Object.values(HeaderMode).includes(headerMode))
    bad('Modo de cabeçalho inválido.')

  const heroSide = pick('heroSide', null) as HeroSide | null
  if (heroSide !== null && !Object.values(HeroSide).includes(heroSide))
    bad('Lado do hero inválido.')

  const out: CampaignWrite = {
    name,
    startsAt,
    endsAt,
    palette,
    headerMode,
    title: text(pick('title', null), 'Título'),
    subtitle: text(pick('subtitle', null), 'Frase'),
    buttonLabel: text(pick('buttonLabel', null), 'Botão'),
    // lado só existe no modo hero
    heroSide: headerMode === HeaderMode.HERO ? heroSide : null,
    desktopImageUrl: text(pick('desktopImageUrl', null), 'Imagem desktop'),
    desktopFocusX: focus(input.desktopFocusX, base?.desktopFocusX ?? 50),
    desktopFocusY: focus(input.desktopFocusY, base?.desktopFocusY ?? 50),
    mobileImageUrl: text(pick('mobileImageUrl', null), 'Imagem celular'),
    mobileFocusX: focus(input.mobileFocusX, base?.mobileFocusX ?? 50),
    mobileFocusY: focus(input.mobileFocusY, base?.mobileFocusY ?? 50),
    desktopHeight: height(
      input.desktopHeight,
      base?.desktopHeight ?? DEFAULT_DESKTOP_HEIGHT
    ),
    mobileHeight: height(
      input.mobileHeight,
      base?.mobileHeight ?? DEFAULT_MOBILE_HEIGHT
    ),
    homeTitle: text(pick('homeTitle', null), 'Título da home'),
    homeText: text(pick('homeText', null), 'Texto da home'),
    homeDesktopImageUrl: text(
      pick('homeDesktopImageUrl', null),
      'Imagem da home (desktop)'
    ),
    homeMobileImageUrl: text(
      pick('homeMobileImageUrl', null),
      'Imagem da home (celular)'
    )
  }

  if (headerMode === HeaderMode.TEXT && !out.title)
    bad('Informe o título do cabeçalho.')
  if (
    headerMode === HeaderMode.BANNER &&
    (!out.desktopImageUrl || !out.mobileImageUrl)
  )
    bad('O modo banner exige a imagem de desktop e a de celular.')
  if (headerMode === HeaderMode.HERO && !out.heroSide)
    bad('O modo hero exige o lado da imagem (esquerda ou direita).')

  return out
}
