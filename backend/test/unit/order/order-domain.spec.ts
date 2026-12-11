import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import {
  generateOrderCode,
  ORDER_CODE_ALPHABET
} from '@/modules/order/domain/services/order-code'
import {
  canTransition,
  isHandledStatus
} from '@/modules/order/domain/services/order-status'
import {
  RouteCandidate,
  pickReseller
} from '@/modules/order/domain/services/order-routing'
import { normalizeWhatsapp } from '@/modules/order/domain/services/order-whatsapp'

const cand = (
  id: string,
  distanceKm: number,
  lastOrderAt: Date | null = null
): RouteCandidate => ({
  id,
  distanceKm,
  lastOrderAt,
  phone: '11987654321',
  coverage: 1
})

describe('pickReseller (função pura de escolha)', () => {
  it('sem candidata devolve null', () => {
    expect(pickReseller([], 1)).toBeNull()
  })

  it('a mais próxima ganha quando fora da faixa de empate', () => {
    const r = pickReseller([cand('b', 12), cand('a', 5)], 1)
    expect(r?.candidate.id).toBe('a')
    expect(r?.assignedBy).toBe(OrderAssignedBy.NEAREST)
  })

  it('empate dentro da faixa: menor last_order_at (recebeu há mais tempo)', () => {
    const r = pickReseller(
      [
        cand('a', 5, new Date('2026-12-05T10:00:00Z')),
        cand('b', 5.8, new Date('2026-12-04T10:00:00Z'))
      ],
      1
    )
    expect(r?.candidate.id).toBe('b')
    expect(r?.assignedBy).toBe(OrderAssignedBy.ROUND_ROBIN)
  })

  it('last_order_at nulo vem primeiro', () => {
    const r = pickReseller(
      [cand('a', 5, new Date('2020-01-01T00:00:00Z')), cand('b', 5.5, null)],
      1
    )
    expect(r?.candidate.id).toBe('b')
  })

  it('persistindo o empate, menor id', () => {
    const r = pickReseller([cand('z', 5, null), cand('m', 5, null)], 1)
    expect(r?.candidate.id).toBe('m')
  })

  it('quem está além da faixa não entra no desempate, mesmo sem nunca ter recebido', () => {
    const r = pickReseller(
      [cand('a', 5, new Date('2026-12-05T10:00:00Z')), cand('b', 6.5, null)],
      1
    )
    expect(r?.candidate.id).toBe('a')
    expect(r?.assignedBy).toBe(OrderAssignedBy.NEAREST)
  })

  it('a borda da faixa conta (diferença igual à faixa)', () => {
    const r = pickReseller([cand('a', 5, new Date()), cand('b', 6, null)], 1)
    expect(r?.candidate.id).toBe('b')
  })

  it('faixa 0 só empata distâncias idênticas', () => {
    expect(
      pickReseller([cand('a', 5, new Date()), cand('b', 5.01, null)], 0)
        ?.candidate.id
    ).toBe('a')
  })

  it('não altera o vetor recebido', () => {
    const input = [cand('b', 12), cand('a', 5)]
    pickReseller(input, 1)
    expect(input.map((c) => c.id)).toEqual(['b', 'a'])
  })
})

describe('generateOrderCode', () => {
  it('6 caracteres do alfabeto sem ambíguos', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateOrderCode()
      expect(code).toHaveLength(6)
      expect(code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/)
    }
  })

  it('alfabeto não tem 0, O, 1, I nem L', () => {
    for (const ch of ['0', 'O', '1', 'I', 'L']) {
      expect(ORDER_CODE_ALPHABET).not.toContain(ch)
    }
  })

  it('usa o sorteador injetado', () => {
    const code = generateOrderCode(() => 0)
    expect(code).toBe(ORDER_CODE_ALPHABET[0].repeat(6))
  })
})

describe('normalizeWhatsapp', () => {
  it.each([
    ['(11) 98765-4321', '5511987654321'],
    ['11987654321', '5511987654321'],
    ['1134567890', '551134567890'],
    ['+55 11 98765-4321', '5511987654321'],
    ['5511987654321', '5511987654321'],
    ['551134567890', '551134567890']
  ])('%s vira %s', (input, expected) => {
    expect(normalizeWhatsapp(input)).toBe(expected)
  })

  it.each([
    '',
    '123',
    'abc',
    '12345678901234',
    '4411987654321',
    null,
    undefined
  ])('inválido (%s) devolve null', (input) => {
    expect(normalizeWhatsapp(input as string)).toBeNull()
  })
})

describe('transições de status', () => {
  it('NEW → CONTACTED → CONFIRMED/LOST', () => {
    expect(canTransition(OrderStatus.NEW, OrderStatus.CONTACTED)).toBe(true)
    expect(canTransition(OrderStatus.CONTACTED, OrderStatus.CONFIRMED)).toBe(
      true
    )
    expect(canTransition(OrderStatus.CONTACTED, OrderStatus.LOST)).toBe(true)
  })

  it.each([
    [OrderStatus.NEW, OrderStatus.CONFIRMED],
    [OrderStatus.NEW, OrderStatus.LOST],
    [OrderStatus.NEW, OrderStatus.EXPIRED],
    [OrderStatus.NEW, OrderStatus.NEW],
    [OrderStatus.CONTACTED, OrderStatus.NEW],
    [OrderStatus.CONTACTED, OrderStatus.EXPIRED],
    [OrderStatus.CONFIRMED, OrderStatus.CONTACTED],
    [OrderStatus.LOST, OrderStatus.CONTACTED],
    [OrderStatus.EXPIRED, OrderStatus.CONTACTED]
  ])('%s → %s é inválida', (from, to) => {
    expect(canTransition(from, to)).toBe(false)
  })

  it('só CONTACTED e CONFIRMED contam como order atendido', () => {
    expect(isHandledStatus(OrderStatus.CONTACTED)).toBe(true)
    expect(isHandledStatus(OrderStatus.CONFIRMED)).toBe(true)
    expect(isHandledStatus(OrderStatus.LOST)).toBe(false)
    expect(isHandledStatus(OrderStatus.NEW)).toBe(false)
  })
})
