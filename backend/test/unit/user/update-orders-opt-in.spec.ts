import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { ForbiddenException } from '@nestjs/common'
import { UpdateOrdersOptInDto } from '@/modules/user/application/dtos/update-orders-opt-in.dto'
import { UpdateOrdersOptInUseCase } from '@/modules/user/application/use-cases/update-orders-opt-in.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeDomainUser } from './user-fixtures'

describe('UpdateOrdersOptInUseCase', () => {
  const payloadOf = (u: ReturnType<typeof makeDomainUser>) => ({
    id: u.id,
    email: 'x@preciosas.test',
    role: u.role,
    status: u.status,
    name: 'x'
  })

  const build = (user = makeDomainUser(Role.RESELLER)) => {
    const repo = {
      findById: jest.fn().mockResolvedValue(user),
      updateOrdersOptIn: jest.fn().mockImplementation(async (_id, enabled) => {
        user.ordersOptIn = enabled
        return user
      })
    }
    return { user, repo, useCase: new UpdateOrdersOptInUseCase(repo as never) }
  }

  it('revendedora com coordenadas liga e vê hasLocation true', async () => {
    const { user, useCase, repo } = build(
      makeDomainUser(Role.RESELLER, { lat: -23.55, lng: -46.63 })
    )
    await expect(
      useCase.execute({ enabled: true }, payloadOf(user))
    ).resolves.toEqual({ ordersOptIn: true, hasLocation: true })
    expect(repo.updateOrdersOptIn).toHaveBeenCalledWith(user.id, true)
  })

  it('sem coordenadas é permitido, mas avisa com hasLocation false', async () => {
    const { user, useCase } = build()
    await expect(
      useCase.execute({ enabled: true }, payloadOf(user))
    ).resolves.toEqual({ ordersOptIn: true, hasLocation: false })
  })

  it('desligar funciona', async () => {
    const { user, useCase } = build(
      makeDomainUser(Role.RESELLER, { ordersOptIn: true })
    )
    await expect(
      useCase.execute({ enabled: false }, payloadOf(user))
    ).resolves.toMatchObject({ ordersOptIn: false })
  })

  it.each([Role.ADMIN, Role.ASSISTANT, Role.UNASSIGNED])(
    '%s não pode (só RESELLER)',
    async (role) => {
      const { user, useCase, repo } = build(makeDomainUser(role))
      await expect(
        useCase.execute({ enabled: true }, payloadOf(user))
      ).rejects.toThrow(ForbiddenException)
      expect(repo.updateOrdersOptIn).not.toHaveBeenCalled()
    }
  )

  it('o DTO exige booleano', async () => {
    const check = async (v: unknown) =>
      (await validate(plainToInstance(UpdateOrdersOptInDto, { enabled: v })))
        .length
    expect(await check(true)).toBe(0)
    expect(await check('true')).toBeGreaterThan(0)
    expect(await check(undefined)).toBeGreaterThan(0)
  })
})
