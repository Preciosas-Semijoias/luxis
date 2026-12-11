import { describe, expect, it } from 'vitest'
import { campaignFixture } from '@/components/campaigns/fixtures'
import {
  campaignPatch,
  campaignToValues,
  displayStatus,
  emptyCampaignValues,
  fitToWindow,
  isLinkable,
  toCampaignsPageParams,
  toCreateDto,
  toUpdateDto
} from './campaigns'

const query = (over: Record<string, unknown> = {}) => ({
  pageIndex: 0,
  pageSize: 50,
  columnFilters: [] as { id: string; value: unknown }[],
  ...over
})

describe('toCampaignsPageParams', () => {
  it('página e busca', () => {
    expect(
      toCampaignsPageParams(query({ pageIndex: 2, globalFilter: ' natal ' }))
    ).toEqual({
      page: 3,
      limit: 50,
      q: 'natal'
    })
  })
  it('estado vira `status`; Arquivadas vira `archived`', () => {
    expect(
      toCampaignsPageParams(
        query({ columnFilters: [{ id: 'status', value: ['ACTIVE'] }] })
      )
    ).toMatchObject({ status: 'ACTIVE' })
    const archived = toCampaignsPageParams(
      query({ columnFilters: [{ id: 'status', value: ['ARCHIVED'] }] })
    )
    expect(archived.archived).toBe(true)
    expect(archived.status).toBeUndefined()
  })
  it('estado desconhecido é ignorado', () => {
    expect(
      toCampaignsPageParams(
        query({ columnFilters: [{ id: 'status', value: ['X'] }] })
      )
    ).toEqual({ page: 1, limit: 50 })
  })
})

describe('displayStatus', () => {
  it('arquivada vence a janela', () => {
    expect(displayStatus({ status: 'ACTIVE', archived: true })).toBe('ARCHIVED')
    expect(displayStatus({ status: 'ENDED', archived: false })).toBe('ENDED')
  })
})

describe('valores do formulário', () => {
  it('ida e volta: campanha -> valores -> dto', () => {
    const values = campaignToValues(
      campaignFixture({ subtitle: '  frase  ', buttonLabel: null })
    )
    expect(values.buttonLabel).toBe('')
    const dto = toUpdateDto({
      ...values,
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-26T10:00'
    })
    expect(dto.subtitle).toBe('frase')
    expect(dto.buttonLabel).toBeNull()
    expect(dto.heroSide).toBeNull()
  })
  it('altura da imagem: padrão 420/360, vai e volta pelo formulário e pelo dto', () => {
    expect(emptyCampaignValues()).toMatchObject({
      desktopHeight: 420,
      mobileHeight: 360
    })
    const values = campaignToValues(
      campaignFixture({ desktopHeight: 300, mobileHeight: 200 })
    )
    expect(values).toMatchObject({ desktopHeight: 300, mobileHeight: 200 })
    const dto = toUpdateDto({
      ...values,
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-26T10:00'
    })
    expect(dto).toMatchObject({ desktopHeight: 300, mobileHeight: 200 })
  })

  it('heroSide só vale no modo HERO', () => {
    const base = {
      ...emptyCampaignValues(),
      name: 'X',
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-02T10:00',
      heroSide: 'LEFT' as const
    }
    expect(toCreateDto({ ...base, headerMode: 'TEXT' }).heroSide).toBeNull()
    expect(toCreateDto({ ...base, headerMode: 'HERO' }).heroSide).toBe('LEFT')
  })

  it('edição sem janela não manda startsAt/endsAt (a janela muda só pelo diálogo)', () => {
    const values = {
      ...campaignToValues(campaignFixture()),
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-26T10:00'
    }
    const without = toUpdateDto(values, { withWindow: false })
    expect('startsAt' in without).toBe(false)
    expect('endsAt' in without).toBe(false)
    expect(toUpdateDto(values).startsAt).toBeDefined()
  })
})

describe('fitToWindow / isLinkable / campaignPatch', () => {
  const win = {
    startsAt: '2026-12-01T10:00:00.000Z',
    endsAt: '2026-12-26T10:00:00.000Z'
  }
  it('datas vazias ou fora da janela viram a janela; dentro, ficam', () => {
    expect(fitToWindow({ startsAt: '', endsAt: '' }, win)).toMatchObject({
      startsAt: expect.stringMatching(/^2026-12-01T/),
      endsAt: expect.stringMatching(/^2026-12-26T/)
    })
    expect(
      fitToWindow(
        { startsAt: '2026-11-01T10:00', endsAt: '2026-12-10T10:00' },
        win
      )
    ).not.toBeNull()
    expect(
      fitToWindow(
        { startsAt: '2026-12-05T10:00', endsAt: '2026-12-10T10:00' },
        win
      )
    ).toBeNull()
  })
  it('só agendada ou ativa e não arquivada recebe ofertas', () => {
    expect(isLinkable({ status: 'ACTIVE', archived: false })).toBe(true)
    expect(isLinkable({ status: 'SCHEDULED', archived: false })).toBe(true)
    expect(isLinkable({ status: 'ENDED', archived: false })).toBe(false)
    expect(isLinkable({ status: 'ACTIVE', archived: true })).toBe(false)
  })
  it('campaignPatch só leva o que mudou; vazio desliga com null', () => {
    expect(campaignPatch('', null)).toEqual({})
    expect(campaignPatch('c1', 'c1')).toEqual({})
    expect(campaignPatch('c2', 'c1')).toEqual({ campaignId: 'c2' })
    expect(campaignPatch('', 'c1')).toEqual({ campaignId: null })
  })
})
