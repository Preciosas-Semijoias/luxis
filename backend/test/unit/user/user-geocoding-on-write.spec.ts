import { UpdateUserRoleUseCase } from '@/modules/user/application/use-cases/update-user-role.use-case'
import { UpdateUserUseCase } from '@/modules/user/application/use-cases/update-user.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeDomainUser } from './user-fixtures'

describe('geocodificação ao gravar a residência (falha nunca bloqueia)', () => {
  const admin = makeUser(Role.ADMIN)

  describe('UpdateUserUseCase', () => {
    const build = (
      user = makeDomainUser(Role.RESELLER, { lat: -1.1, lng: -2.2 }),
      resolve = jest.fn().mockResolvedValue({ lat: -23.55, lng: -46.63 })
    ) => {
      const repo = {
        findById: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockImplementation(async (u) => u)
      }
      return {
        repo,
        resolve,
        useCase: new UpdateUserUseCase(
          repo as never,
          { resolve } as never,
          {} as never
        )
      }
    }

    it('CEP novo de revendedora regrava lat/lng pelo geocodificador', async () => {
      const { useCase, resolve } = build()
      const out = await useCase.execute(
        'x' as never,
        { postalCode: '20040020' },
        admin
      )
      expect(resolve).toHaveBeenCalledTimes(1)
      expect(resolve.mock.calls[0][0].getValue()).toBe('20040020')
      expect(out).toMatchObject({ lat: -23.55, lng: -46.63 })
    })

    it('CEP novo com falha de geocodificação grava mesmo assim, com coordenadas nulas', async () => {
      const { useCase, repo } = build(
        undefined,
        jest.fn().mockResolvedValue({ lat: null, lng: null })
      )
      const out = await useCase.execute(
        'x' as never,
        { postalCode: '20040020' },
        admin
      )
      expect(repo.update).toHaveBeenCalled()
      expect(out).toMatchObject({ lat: null, lng: null })
    })

    it('sem mudança de CEP mantém as coordenadas (ajuste manual preservado) e não geocodifica', async () => {
      const { useCase, resolve } = build()
      const out = await useCase.execute('x' as never, { name: 'Joana' }, admin)
      expect(resolve).not.toHaveBeenCalled()
      expect(out).toMatchObject({ lat: -1.1, lng: -2.2 })
    })

    it('mantém opt-in e last_order_at ao reconstruir o usuário', async () => {
      const last = new Date('2026-01-01T00:00:00Z')
      const { useCase } = build(
        makeDomainUser(Role.RESELLER, { ordersOptIn: true, lastOrderAt: last })
      )
      const out = await useCase.execute('x' as never, { name: 'Joana' }, admin)
      expect(out.ordersOptIn).toBe(true)
      expect(out.lastOrderAt).toBe(last)
    })

    it('quem não é revendedora não é geocodificado; coordenadas antigas são limpas', async () => {
      const { useCase, resolve } = build(
        makeDomainUser(Role.ASSISTANT, { lat: -1.1, lng: -2.2 })
      )
      const out = await useCase.execute(
        'x' as never,
        { postalCode: '20040020' },
        admin
      )
      expect(resolve).not.toHaveBeenCalled()
      expect(out).toMatchObject({ lat: null, lng: null })
    })
  })

  describe('UpdateUserRoleUseCase', () => {
    const build = (user = makeDomainUser(Role.UNASSIGNED)) => {
      const resolve = jest.fn().mockResolvedValue({ lat: -23.55, lng: -46.63 })
      const repo = {
        findById: jest.fn().mockResolvedValue(user),
        updateRole: jest.fn().mockImplementation(async (_id, role) => {
          user.role = role
          return user
        }),
        updateLocation: jest.fn().mockImplementation(async (_id, lat, lng) => {
          user.lat = lat
          user.lng = lng
          return user
        })
      }
      return {
        repo,
        resolve,
        useCase: new UpdateUserRoleUseCase(repo as never, { resolve } as never)
      }
    }

    it('virar revendedora sem coordenadas geocodifica o CEP da residência', async () => {
      const { useCase, repo } = build()
      const out = await useCase.execute(
        'x' as never,
        { role: Role.RESELLER },
        admin
      )
      expect(repo.updateLocation).toHaveBeenCalledWith(
        'x' as never,
        -23.55,
        -46.63
      )
      expect(out).toMatchObject({ lat: -23.55, lng: -46.63 })
    })

    it('falha na geocodificação não bloqueia a mudança de papel', async () => {
      const { useCase, repo, resolve } = build()
      resolve.mockResolvedValue({ lat: null, lng: null })
      const out = await useCase.execute(
        'x' as never,
        { role: Role.RESELLER },
        admin
      )
      expect(repo.updateLocation).not.toHaveBeenCalled()
      expect(out.role).toBe(Role.RESELLER)
    })

    it('já com coordenadas (ajuste manual) não regeocodifica', async () => {
      const { useCase, resolve } = build(
        makeDomainUser(Role.UNASSIGNED, { lat: -1, lng: -2 })
      )
      await useCase.execute('x' as never, { role: Role.RESELLER }, admin)
      expect(resolve).not.toHaveBeenCalled()
    })
  })
})
