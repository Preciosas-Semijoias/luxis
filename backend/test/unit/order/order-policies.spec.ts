import { Order } from '@/modules/order/domain/entities/order.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { OrderCaslRule } from '@/shared/infra/auth/casl/rules/order.rules'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { ManageOrderPolicy } from '@/shared/infra/auth/policies/order/manage-order.policy'
import { ReadOrderPolicy } from '@/shared/infra/auth/policies/order/read-order.policy'
import { UpdateOrderPolicy } from '@/shared/infra/auth/policies/order/update-order.policy'
import { makeUser } from '../helpers/stock-fixtures'
import { makeOrder } from './order-fixtures'

describe('políticas CASL de pedido', () => {
  const factory = new CaslAbilityFactory([new OrderCaslRule()])

  const reseller = makeUser(Role.RESELLER)
  const other = makeUser(Role.RESELLER)
  const admin = makeUser(Role.ADMIN)
  const assistant = makeUser(Role.ASSISTANT)
  const unassigned = makeUser(Role.UNASSIGNED)

  const mine = makeOrder({ resellerId: reseller.id })
  const theirs = makeOrder({ resellerId: other.id })
  const adminOrder = makeOrder({ resellerId: null })

  it('revendedora lê e atualiza só os próprios orders', () => {
    const ability = factory.createForUser(reseller)
    expect(ability.can(Actions.Read, mine)).toBe(true)
    expect(ability.can(Actions.Update, mine)).toBe(true)
    expect(ability.can(Actions.Read, theirs)).toBe(false)
    expect(ability.can(Actions.Update, theirs)).toBe(false)
    expect(ability.can(Actions.Read, adminOrder)).toBe(false)
    expect(ability.can(Actions.Update, adminOrder)).toBe(false)
  })

  it('revendedora não cria, apaga nem gerencia orders', () => {
    const ability = factory.createForUser(reseller)
    expect(ability.can(Actions.Create, Order)).toBe(false)
    expect(ability.can(Actions.Delete, mine)).toBe(false)
    expect(ability.can(Actions.Manage, Order)).toBe(false)
  })

  it('admin gerencia todos', () => {
    const ability = factory.createForUser(admin)
    for (const order of [mine, theirs, adminOrder]) {
      expect(ability.can(Actions.Read, order)).toBe(true)
      expect(ability.can(Actions.Update, order)).toBe(true)
      expect(ability.can(Actions.Delete, order)).toBe(true)
    }
    expect(ability.can(Actions.Manage, Order)).toBe(true)
  })

  it.each([
    ['assistente', assistant],
    ['sem papel', unassigned]
  ])('%s não acessa orders', (_n, user) => {
    const ability = factory.createForUser(user)
    expect(ability.can(Actions.Read, Order)).toBe(false)
    expect(ability.can(Actions.Update, Order)).toBe(false)
    expect(ability.can(Actions.Read, mine)).toBe(false)
  })

  it('as políticas das rotas seguem as regras', () => {
    const r = factory.createForUser(reseller)
    const a = factory.createForUser(admin)
    const s = factory.createForUser(assistant)
    expect(new ReadOrderPolicy().handle(r)).toBe(true)
    expect(new UpdateOrderPolicy().handle(r)).toBe(true)
    // lista geral é só da administração
    expect(new ManageOrderPolicy().handle(r)).toBe(false)
    expect(new ManageOrderPolicy().handle(a)).toBe(true)
    expect(new ReadOrderPolicy().handle(s)).toBe(false)
    expect(new UpdateOrderPolicy().handle(s)).toBe(false)
    expect(new ManageOrderPolicy().handle(s)).toBe(false)
  })
})
