import { randomUUID, UUID } from 'crypto'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'

/** Cliente sintética (lat/lng são campos internos não enumeráveis da entidade). */
export function makeCustomer(
  over: {
    status?: CustomerStatus
    lat?: number | null
    lng?: number | null
    sub?: string
  } = {}
): Customer {
  return new Customer(
    randomUUID(),
    new Name('Maria Teste'),
    new PhoneNumber('11987654321'),
    {
      status: over.status ?? CustomerStatus.ACTIVE,
      lat: over.lat === undefined ? -23.55 : over.lat,
      lng: over.lng === undefined ? -46.63 : over.lng,
      cognitoSub: over.sub ?? 'sub-1',
      cpfMask: '***.***.***-25',
      cep: '01001000'
    }
  )
}

export function makeOrder(over: Partial<Order> = {}): Order {
  const now = new Date('2026-12-05T10:00:00')
  const d = {
    id: randomUUID() as UUID,
    code: 'AB23CD',
    customerId: randomUUID() as UUID,
    resellerId: randomUUID() as UUID | null,
    assignedBy: OrderAssignedBy.NEAREST,
    distanceKm: 4.2 as number | null,
    status: OrderStatus.NEW,
    waOpenedAt: null as Date | null,
    contactedAt: null as Date | null,
    createdAt: now,
    updatedAt: now,
    items: [] as OrderItem[],
    migrated: false,
    appliedRules: [] as OrderAppliedRule[],
    ...over
  }
  return new Order(
    d.id,
    d.code,
    d.customerId,
    d.resellerId,
    d.assignedBy,
    d.distanceKm,
    d.status,
    d.waOpenedAt,
    d.contactedAt,
    d.createdAt,
    d.updatedAt,
    d.items,
    d.migrated,
    d.appliedRules
  )
}

export const SETTINGS = {
  adminWhatsapp: '5511900000000',
  radiusKm: 30,
  tieBandKm: 1
}

/** Varre o JSON e devolve todas as chaves de todos os níveis. */
export const collectKeys = (
  value: unknown,
  acc = new Set<string>()
): Set<string> => {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, acc)
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      acc.add(k)
      collectKeys(v, acc)
    }
  }
  return acc
}
