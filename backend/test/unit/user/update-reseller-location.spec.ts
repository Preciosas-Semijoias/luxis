import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common'
import { UpdateResellerLocationDto } from '@/modules/user/application/dtos/update-reseller-location.dto'
import { UpdateResellerLocationUseCase } from '@/modules/user/application/use-cases/update-reseller-location.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeDomainUser } from './user-fixtures'

describe('UpdateResellerLocationUseCase (ajuste pelo admin)', () => {
  const admin = makeUser(Role.ADMIN)
  const reseller = makeDomainUser(Role.RESELLER)

  const build = (found: unknown = reseller) => {
    const repo = {
      findById: jest.fn().mockResolvedValue(found),
      updateLocation: jest.fn().mockImplementation(async (_id, lat, lng) => {
        reseller.lat = lat
        reseller.lng = lng
        return reseller
      })
    }
    return { repo, useCase: new UpdateResellerLocationUseCase(repo as never) }
  }

  it('admin grava lat/lng da revendedora', async () => {
    const { useCase, repo } = build()
    await useCase.execute(reseller.id, { lat: -23.55, lng: -46.63 }, admin)
    expect(repo.updateLocation).toHaveBeenCalledWith(
      reseller.id,
      -23.55,
      -46.63
    )
  })

  it.each([Role.RESELLER, Role.ASSISTANT])('%s é barrada', async (role) => {
    const { useCase, repo } = build()
    await expect(
      useCase.execute(reseller.id, { lat: -23.55, lng: -46.63 }, makeUser(role))
    ).rejects.toThrow(ForbiddenException)
    expect(repo.updateLocation).not.toHaveBeenCalled()
  })

  it('usuário inexistente e não revendedora', async () => {
    await expect(
      build(null).useCase.execute(reseller.id, { lat: -23, lng: -50 }, admin)
    ).rejects.toThrow(NotFoundException)
    await expect(
      build(makeDomainUser(Role.ADMIN)).useCase.execute(
        reseller.id,
        { lat: -23, lng: -46 },
        admin
      )
    ).rejects.toThrow(BadRequestException)
  })

  describe('DTO', () => {
    const errs = async (plain: Record<string, unknown>) =>
      (await validate(plainToInstance(UpdateResellerLocationDto, plain))).length

    it('aceita faixa do Brasil com até 5 casas', async () => {
      expect(await errs({ lat: -23.55123, lng: -46.63 })).toBe(0)
      expect(await errs({ lat: -34, lng: -74 })).toBe(0)
      expect(await errs({ lat: 6, lng: -28 })).toBe(0)
    })

    it.each([
      [{ lat: -34.1, lng: -46 }],
      [{ lat: 6.1, lng: -46 }],
      [{ lat: -23, lng: -74.1 }],
      [{ lat: -23, lng: -27.9 }],
      [{ lat: -23.123456, lng: -46 }],
      [{ lat: '-23', lng: -46 }],
      [{ lat: -23 }]
    ])('rejeita %j', async (plain) => {
      expect(await errs(plain)).toBeGreaterThan(0)
    })
  })
})
