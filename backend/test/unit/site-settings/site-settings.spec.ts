import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { Ability, AbilityBuilder } from '@casl/ability'
import { GetSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/get-site-settings.use-case'
import { UpdateSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/update-site-settings.use-case'
import { UpdateSiteSettingsDto } from '@/modules/site-settings/application/dtos/update-site-settings.dto'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { SiteSettingsCaslRule } from '@/shared/infra/auth/casl/rules/site-settings.rules'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { ReadSiteSettingsPolicy } from '@/shared/infra/auth/policies/site-settings/read-site-settings.policy'
import { UpdateSiteSettingsPolicy } from '@/shared/infra/auth/policies/site-settings/update-site-settings.policy'
import { PublicSiteSettingsController } from '@/modules/site-settings/presentation/public-site-settings.controller'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { makeUser } from '../helpers/stock-fixtures'

const defaults = (): SiteSettings =>
  new SiteSettings(
    '5500000000000',
    30,
    1,
    'https://www.instagram.com/preciosastt_semijoias/',
    'Preciosas Semijoias',
    new Date('2026-12-04T00:00:00Z')
  )

const makeRepository = (initial = defaults()) => {
  let current = initial
  return {
    get: jest.fn(async () => current),
    update: jest.fn(async (patch: Partial<SiteSettings>) => {
      current = Object.assign(
        new SiteSettings(
          current.adminWhatsapp,
          current.radiusKm,
          current.tieBandKm,
          current.instagramUrl,
          current.businessName,
          current.updatedAt
        ),
        patch
      )
      return current
    })
  }
}

const validateDto = async (plain: Record<string, unknown>) =>
  (await validate(plainToInstance(UpdateSiteSettingsDto, plain))).map(
    (e) => e.property
  )

const abilityFor = (role: Role): AppAbility => {
  const builder = new AbilityBuilder<AppAbility>(Ability as never)
  new SiteSettingsCaslRule().buildFor(makeUser(role), builder)
  return builder.build()
}

describe('configurações do site', () => {
  describe('casos de uso', () => {
    it('lê a linha única', async () => {
      const repo = makeRepository()
      const result = await new GetSiteSettingsUseCase(repo as never).execute()
      expect(result.adminWhatsapp).toBe('5500000000000')
      expect(result.radiusKm).toBe(30)
    })

    it('atualiza só os campos enviados', async () => {
      const repo = makeRepository()
      const result = await new UpdateSiteSettingsUseCase(repo as never).execute(
        { adminWhatsapp: '5511987654321' }
      )
      expect(repo.update).toHaveBeenCalledWith({
        adminWhatsapp: '5511987654321'
      })
      expect(result.adminWhatsapp).toBe('5511987654321')
      expect(result.businessName).toBe('Preciosas Semijoias')
    })

    it('ignora campos indefinidos no patch', async () => {
      const repo = makeRepository()
      await new UpdateSiteSettingsUseCase(repo as never).execute({
        businessName: 'Outra Marca',
        instagramUrl: undefined
      })
      expect(repo.update).toHaveBeenCalledWith({ businessName: 'Outra Marca' })
    })
  })

  describe('validação do DTO', () => {
    it('aceita valores válidos', async () => {
      expect(
        await validateDto({
          adminWhatsapp: '5511987654321',
          instagramUrl: 'https://www.instagram.com/loja/',
          businessName: 'Loja',
          radiusKm: 500,
          tieBandKm: 0
        })
      ).toEqual([])
      expect(await validateDto({ adminWhatsapp: '551187654321' })).toEqual([])
    })

    it.each(['11987654321', '+5511987654321', '55119876543210', 'abc'])(
      'rejeita WhatsApp %s',
      async (value) => {
        expect(await validateDto({ adminWhatsapp: value })).toContain(
          'adminWhatsapp'
        )
      }
    )

    it.each([
      'http://www.instagram.com/loja',
      'https://example.com/loja',
      'https://instagram.com.evil.com/x',
      'nao-e-url'
    ])('rejeita Instagram %s', async (value) => {
      expect(await validateDto({ instagramUrl: value })).toContain(
        'instagramUrl'
      )
    })

    it('aceita instagram.com sem www', async () => {
      expect(
        await validateDto({ instagramUrl: 'https://instagram.com/loja' })
      ).toEqual([])
    })

    it('valida nome, raio e faixa', async () => {
      expect(await validateDto({ businessName: 'A' })).toContain('businessName')
      expect(await validateDto({ businessName: 'x'.repeat(81) })).toContain(
        'businessName'
      )
      expect(await validateDto({ radiusKm: 0 })).toContain('radiusKm')
      expect(await validateDto({ radiusKm: 501 })).toContain('radiusKm')
      expect(await validateDto({ radiusKm: 1.5 })).toContain('radiusKm')
      expect(await validateDto({ tieBandKm: -1 })).toContain('tieBandKm')
      expect(await validateDto({ tieBandKm: 50.5 })).toContain('tieBandKm')
    })
  })

  describe('política', () => {
    it('admin lê e atualiza', () => {
      const ability = abilityFor(Role.ADMIN)
      expect(new ReadSiteSettingsPolicy().handle(ability)).toBe(true)
      expect(new UpdateSiteSettingsPolicy().handle(ability)).toBe(true)
    })

    it.each([Role.RESELLER, Role.ASSISTANT])(
      '%s não lê nem atualiza',
      (role) => {
        const ability = abilityFor(role)
        expect(ability.can(Actions.Read, SiteSettings)).toBe(false)
        expect(new ReadSiteSettingsPolicy().handle(ability)).toBe(false)
        expect(new UpdateSiteSettingsPolicy().handle(ability)).toBe(false)
      }
    )
  })

  describe('controller público', () => {
    it('expõe só WhatsApp, Instagram e nome (sem raio nem faixa)', async () => {
      const repo = makeRepository()
      const controller = new PublicSiteSettingsController(
        new GetSiteSettingsUseCase(repo as never)
      )
      const body = await controller.get()
      expect(body).toEqual({
        adminWhatsapp: '5500000000000',
        instagramUrl: 'https://www.instagram.com/preciosastt_semijoias/',
        businessName: 'Preciosas Semijoias'
      })
      expect(body).not.toHaveProperty('radiusKm')
      expect(body).not.toHaveProperty('tieBandKm')
    })
  })
})
