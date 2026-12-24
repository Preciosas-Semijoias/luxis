import { randomUUID, UUID } from 'crypto'
import { ProductController } from '@/modules/product/presentation/product.controller'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { SerialNumber } from '@/modules/product/domain/value-objects/serial-number.vo'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const product = () =>
  new Product(
    randomUUID() as UUID,
    new SerialNumber('0424A-BR-BAB-001'),
    randomUUID() as UUID,
    randomUUID() as UUID,
    new Currency('10.00'),
    new Currency('30.00')
  )
const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

/** Peso por peça no ProductController: só staff (ADMIN/ASSISTANT) recebe `measuredWeightG`. */
describe('ProductController: peso por peça (staff x revendedora)', () => {
  const p = product()
  const build = () => {
    const reader = {
      byIds: jest.fn().mockResolvedValue(new Map([[p.id, '2.350']]))
    }
    const controller = new ProductController(
      { execute: jest.fn().mockResolvedValue(p) } as never,
      {
        execute: jest.fn().mockResolvedValue({
          items: [p],
          total: 1,
          statusCounts: {},
          totals: {}
        })
      } as never,
      {} as never,
      {} as never,
      { execute: jest.fn().mockResolvedValue(p) } as never,
      {} as never,
      { execute: jest.fn().mockResolvedValue([p]) } as never,
      reader as never,
      { log: jest.fn(), warn: jest.fn() } as never
    )
    return { controller, reader }
  }

  it.each([Role.ADMIN, Role.ASSISTANT])(
    '%s recebe measuredWeightG em getOne, update, getAvailable e getPage',
    async (role) => {
      const { controller, reader } = build()
      const user = userOf(role)
      expect((await controller.getOne(p.id, user)).measuredWeightG).toBe(
        '2.350'
      )
      expect((await controller.update(p.id, {}, user)).measuredWeightG).toBe(
        '2.350'
      )
      expect((await controller.getAvailable(user))[0].measuredWeightG).toBe(
        '2.350'
      )
      expect(
        (await controller.getPage(user, {} as never)).items[0].measuredWeightG
      ).toBe('2.350')
      expect(reader.byIds).toHaveBeenCalledTimes(4)
    }
  )

  it('revendedora nunca recebe o campo e o leitor nem é consultado', async () => {
    const { controller, reader } = build()
    const user = userOf(Role.RESELLER)
    const dtos = [
      await controller.getOne(p.id, user),
      await controller.update(p.id, {}, user),
      ...(await controller.getPage(user, {} as never)).items
    ]
    for (const dto of dtos) expect('measuredWeightG' in dto).toBe(false)
    expect(reader.byIds).not.toHaveBeenCalled()
  })

  it('revendedora não lê o estoque central', async () => {
    const { controller } = build()
    await expect(
      controller.getAvailable(userOf(Role.RESELLER))
    ).rejects.toThrow('O estoque central é só para a equipe.')
  })
})
