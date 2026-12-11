import type { CampaignDto } from '@/api/model'

/** Campanha de exemplo para os testes (texto, ativa, paleta padrão). */
export const campaignFixture = (over: Partial<CampaignDto> = {}): CampaignDto =>
  ({
    id: 'c1',
    slug: 'natal',
    name: 'Natal Preciosas',
    startsAt: '2026-12-01T10:00:00.000Z',
    endsAt: '2026-12-26T10:00:00.000Z',
    status: 'ACTIVE',
    archived: false,
    palette: 'vinho',
    headerMode: 'TEXT',
    title: 'Natal brilhante',
    subtitle: 'Presentes que ficam',
    buttonLabel: null,
    heroSide: null,
    desktopImageUrl: null,
    desktopFocusX: 50,
    desktopFocusY: 50,
    mobileImageUrl: null,
    mobileFocusX: 50,
    mobileFocusY: 50,
    desktopHeight: 420,
    mobileHeight: 360,
    homeTitle: null,
    homeText: null,
    homeDesktopImageUrl: null,
    homeMobileImageUrl: null,
    createdAt: '2026-11-30T00:00:00.000Z',
    ...over
  }) as CampaignDto
