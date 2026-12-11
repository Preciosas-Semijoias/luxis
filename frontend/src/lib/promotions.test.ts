import { describe, expect, it } from 'vitest'
import type { PromotionDto } from '@/api/model'
import {
  draftToValues,
  editLocks,
  finalPrice,
  promotionToValues,
  toCreateDto,
  toPromotionsPageParams,
  toUpdateDto
} from './promotions'

const NOW = new Date('2026-12-06T12:00:00Z')

const promo = (over: Partial<PromotionDto> = {}): PromotionDto => ({
  id: 'p1',
  campaignId: null,
  campaignName: null,
  name: 'Natal',
  kind: 'FIXED_PRICE',
  status: 'ACTIVE',
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  endedAt: null,
  createdAt: '2026-11-30T00:00:00.000Z',
  targets: [
    {
      id: 't1',
      productModelId: 'm1',
      productModelName: 'Brinco Lua',
      categoryId: null,
      categoryName: null,
      basePrice: '240.00',
      value: '160.00',
      unitLimit: 10,
      consumed: 2,
      reserved: 1,
      remaining: 7
    }
  ],
  ...over
})

describe('finalPrice (mesma regra do servidor)', () => {
  it('preço fixo abaixo do base vale', () => {
    expect(finalPrice('FIXED_PRICE', '160.00', '240.00')).toBe('160.00')
  })
  it('preço fixo igual ou acima do base não vale', () => {
    expect(finalPrice('FIXED_PRICE', '240.00', '240.00')).toBeNull()
    expect(finalPrice('FIXED_PRICE', '300', '240.00')).toBeNull()
  })
  it('percentual arredonda o desconto para baixo em centavos', () => {
    expect(finalPrice('PERCENT_OFF', '33.33', '100.00')).toBe('66.67')
    expect(finalPrice('PERCENT_OFF', '10', '99.99')).toBe('90.00')
  })
  it('percentual 100 (preço zero) e valor inválido não valem', () => {
    expect(finalPrice('PERCENT_OFF', '100', '100.00')).toBeNull()
    expect(finalPrice('PERCENT_OFF', '', '100.00')).toBeNull()
    expect(finalPrice('PERCENT_OFF', 'abc', '100.00')).toBeNull()
    expect(finalPrice('FIXED_PRICE', '0', '100.00')).toBeNull()
  })
  it('aceita vírgula decimal e base inválida não vale', () => {
    expect(finalPrice('FIXED_PRICE', '12,50', '20.00')).toBe('12.50')
    expect(finalPrice('FIXED_PRICE', '10', '0')).toBeNull()
  })
})

describe('editLocks', () => {
  it('antes de começar tudo é editável', () => {
    expect(
      editLocks(
        promo({ status: 'SCHEDULED', startsAt: '2026-12-10T00:00:00Z' }),
        NOW
      )
    ).toEqual({ structure: false, all: false })
  })
  it('depois de começar trava alvo, valor e início', () => {
    expect(editLocks(promo(), NOW)).toEqual({ structure: true, all: false })
  })
  it('encerrada à mão aceita só o nome', () => {
    expect(
      editLocks(
        promo({ status: 'ENDED', endedAt: '2026-12-05T00:00:00Z' }),
        NOW
      )
    ).toEqual({ structure: true, all: true })
  })
})

describe('conversões do formulário', () => {
  it('rascunho de duplicata abre preenchido e sem datas', () => {
    const values = draftToValues({
      name: 'Natal (cópia)',
      kind: 'PERCENT_OFF',
      startsAt: null,
      endsAt: null,
      targets: [
        {
          productModelId: null,
          categoryId: 'c1',
          value: '10.00',
          unitLimit: null
        },
        {
          productModelId: null,
          categoryId: null,
          value: '5.00',
          unitLimit: null
        }
      ]
    })
    expect(values.name).toBe('Natal (cópia)')
    expect(values.startsAt).toBe('')
    expect(values.targets.map((t) => t.scope)).toEqual(['CATEGORY', 'ALL'])
  })

  it('cria: datas viram ISO e limite vazio some', () => {
    const dto = toCreateDto({
      name: ' Natal ',
      kind: 'FIXED_PRICE',
      startsAt: '2026-12-10T09:00',
      endsAt: '2026-12-20T09:00',
      campaignId: '',
      targets: [
        {
          scope: 'MODEL',
          productModelId: 'm1',
          categoryId: '',
          value: '160,00',
          unitLimit: ''
        },
        {
          scope: 'MODEL',
          productModelId: 'm2',
          categoryId: '',
          value: '90',
          unitLimit: '5'
        }
      ]
    })
    expect(dto.name).toBe('Natal')
    expect(dto.startsAt).toBe(new Date('2026-12-10T09:00').toISOString())
    expect(dto.targets[0]).toEqual({ productModelId: 'm1', value: '160.00' })
    expect(dto.targets[1]).toEqual({
      productModelId: 'm2',
      value: '90.00',
      unitLimit: 5
    })
  })

  it('catálogo todo e categoria vão sem limite', () => {
    const dto = toCreateDto({
      name: 'x',
      kind: 'PERCENT_OFF',
      startsAt: '2026-12-10T09:00',
      endsAt: '2026-12-20T09:00',
      campaignId: '',
      targets: [
        {
          scope: 'CATEGORY',
          productModelId: '',
          categoryId: 'c1',
          value: '10',
          unitLimit: '7'
        },
        {
          scope: 'ALL',
          productModelId: '',
          categoryId: '',
          value: '5',
          unitLimit: ''
        }
      ]
    })
    expect(dto.targets[0]).toEqual({ categoryId: 'c1', value: '10.00' })
    expect(dto.targets[1]).toEqual({ value: '5.00' })
  })

  it('editar promoção iniciada manda nome, fim e alvos por id com o mesmo valor', () => {
    const p = promo()
    const values = promotionToValues(p)
    values.name = 'Natal 2'
    values.targets[0].unitLimit = '20'
    expect(toUpdateDto(values, p, NOW)).toEqual({
      name: 'Natal 2',
      endsAt: p.endsAt,
      targets: [
        { id: 't1', productModelId: 'm1', value: '160.00', unitLimit: 20 }
      ]
    })
  })

  it('editar promoção encerrada à mão manda só o nome', () => {
    const p = promo({ status: 'ENDED', endedAt: '2026-12-05T00:00:00Z' })
    const values = promotionToValues(p)
    values.name = 'Outro'
    expect(toUpdateDto(values, p, NOW)).toEqual({ name: 'Outro' })
  })

  it('editar antes de começar manda tudo', () => {
    const p = promo({
      status: 'SCHEDULED',
      startsAt: '2026-12-10T00:00:00.000Z'
    })
    const dto = toUpdateDto(promotionToValues(p), p, NOW)
    expect(dto.kind).toBe('FIXED_PRICE')
    expect(dto.startsAt).toBe('2026-12-10T00:00:00.000Z')
    expect(dto.targets).toHaveLength(1)
  })
})

describe('toPromotionsPageParams', () => {
  it('traduz página, busca e estado', () => {
    expect(
      toPromotionsPageParams({
        pageIndex: 1,
        pageSize: 50,
        columnFilters: [{ id: 'status', value: ['ACTIVE'] }],
        globalFilter: ' natal '
      })
    ).toEqual({ page: 2, limit: 50, q: 'natal', status: 'ACTIVE' })
  })
  it('ignora estado desconhecido', () => {
    expect(
      toPromotionsPageParams({
        pageIndex: 0,
        pageSize: 50,
        columnFilters: [{ id: 'status', value: ['X'] }]
      })
    ).toEqual({ page: 1, limit: 50 })
  })

  it('campanha: só vai no create se escolhida; no update só quando mudou (null desliga)', () => {
    const p = promo({
      status: 'SCHEDULED',
      startsAt: '2026-12-10T00:00:00.000Z'
    })
    const values = promotionToValues(p)
    expect('campaignId' in toCreateDto(values)).toBe(false)
    expect(toCreateDto({ ...values, campaignId: 'c1' }).campaignId).toBe('c1')
    expect('campaignId' in toUpdateDto(values, p, NOW)).toBe(false)
    expect(
      toUpdateDto({ ...values, campaignId: 'c1' }, p, NOW).campaignId
    ).toBe('c1')
    const linked = promo({
      status: 'SCHEDULED',
      startsAt: '2026-12-10T00:00:00.000Z',
      campaignId: 'c1'
    })
    expect(
      toUpdateDto({ ...promotionToValues(linked), campaignId: '' }, linked, NOW)
        .campaignId
    ).toBeNull()
    // iniciada: também leva a campanha; encerrada à mão, nunca
    const started = promo({ campaignId: 'c1' })
    expect(
      toUpdateDto(
        { ...promotionToValues(started), campaignId: 'c2' },
        started,
        NOW
      ).campaignId
    ).toBe('c2')
    const ended = promo({ status: 'ENDED', endedAt: '2026-12-05T00:00:00Z' })
    expect(
      toUpdateDto({ ...promotionToValues(ended), campaignId: 'c9' }, ended, NOW)
    ).toEqual({ name: ended.name })
  })
})
