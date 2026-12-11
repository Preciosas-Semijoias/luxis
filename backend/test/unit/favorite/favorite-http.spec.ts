import { HttpException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import {
  AnonymousFavoriteDto,
  MergeFavoritesDto
} from '@/modules/favorite/application/dtos/favorite.dto'
import { Test } from '@nestjs/testing'
import {
  ANON_FAVORITES_PER_IP_PER_DAY,
  AnonymousFavoriteLimiter,
  ipBucket
} from '@/modules/favorite/application/services/anonymous-favorite-limiter'
import { PublicFavoritesController } from '@/modules/favorite/presentation/public-favorites.controller'
import { SlugParamPipe } from '@/modules/favorite/presentation/slug-param.pipe'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { BySlugsQueryDto } from '@/modules/catalog/application/dtos/catalog-query.dto'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'

const UUID4 = '3f2b8c1e-5a4d-4c6b-9e1f-2a7d8b9c0e11'

const errors = async (cls: new () => object, plain: object) =>
  (await validate(plainToInstance(cls, plain))).map((e) => e.property)

describe('favoritos: validação e limites HTTP', () => {
  it('merge: slugs no máximo 100, formato de slug, visitorId UUID v4', async () => {
    expect(
      await errors(MergeFavoritesDto, { slugs: ['a-b'], visitorId: UUID4 })
    ).toEqual([])
    expect(
      await errors(MergeFavoritesDto, { slugs: Array(101).fill('a') })
    ).toContain('slugs')
    expect(await errors(MergeFavoritesDto, { slugs: ['Maiúscula'] })).toContain(
      'slugs'
    )
    expect(await errors(MergeFavoritesDto, { slugs: ["a'; drop"] })).toContain(
      'slugs'
    )
    expect(
      await errors(MergeFavoritesDto, { slugs: [], visitorId: 'nao-uuid' })
    ).toContain('visitorId')
    expect(await errors(MergeFavoritesDto, { slugs: 'a' })).toContain('slugs')
  })

  it('anônimo: visitorId obrigatório e UUID v4', async () => {
    expect(await errors(AnonymousFavoriteDto, { visitorId: UUID4 })).toEqual([])
    expect(await errors(AnonymousFavoriteDto, {})).toContain('visitorId')
    expect(await errors(AnonymousFavoriteDto, { visitorId: '1' })).toContain(
      'visitorId'
    )
  })

  it('slug na URL: formato do slug do modelo', () => {
    const pipe = new SlugParamPipe()
    expect(pipe.transform('brinco-perola-2')).toBe('brinco-perola-2')
    for (const bad of ['', 'A', 'a b', '../x', 'a--b', 'x'.repeat(81)]) {
      expect(() => pipe.transform(bad)).toThrow()
    }
  })

  it('by-slugs: mais de 100 slugs vira 400; formato inválido vai para missing', async () => {
    const repo = {
      findBySlugs: jest.fn(async () => []),
      findByFormerSlugs: jest.fn(async () => [])
    }
    const uc = new ListCatalogBySlugsUseCase(
      repo as never,
      { resolveForCatalog: jest.fn() } as never
    )
    await expect(
      uc.execute(Array.from({ length: 101 }, (_, i) => `s${i}`))
    ).rejects.toMatchObject({ status: 400 })
    const r = await uc.execute(['ok-1', '../x', 'ok-1'])
    expect(repo.findBySlugs).toHaveBeenCalledWith(['ok-1'])
    expect(r.missing).toEqual(['ok-1', '../x'])
    expect(await errors(BySlugsQueryDto, {})).toContain('slugs')
  })

  describe('limites do contador anônimo', () => {
    const makeController = () => {
      const setAnonymous = { execute: jest.fn(async () => undefined) }
      const controller = new PublicFavoritesController(
        setAnonymous as never,
        new AnonymousFavoriteLimiter(),
        { resolve: () => '203.0.113.9' } as never
      )
      const reply = { header: jest.fn() }
      return { controller, setAnonymous, reply }
    }

    it('throttle por IP declarado (30/min) e teto diário por IP: depois dele, 429 com Retry-After e nada é gravado', async () => {
      const { controller, setAnonymous, reply } = makeController()
      const meta = Reflect.getMetadata(
        'THROTTLER:LIMITdefault',
        PublicFavoritesController
      )
      expect(meta).toBe(30)
      for (let i = 0; i < ANON_FAVORITES_PER_IP_PER_DAY; i++) {
        await controller.add(
          'a-b',
          { visitorId: UUID4 },
          {} as never,
          reply as never
        )
      }
      expect(setAnonymous.execute).toHaveBeenCalledTimes(
        ANON_FAVORITES_PER_IP_PER_DAY
      )
      await expect(
        controller.add(
          'a-b',
          { visitorId: randomVisitor() },
          {} as never,
          reply as never
        )
      ).rejects.toBeInstanceOf(HttpException)
      await expect(
        controller.remove(
          'a-b',
          { visitorId: UUID4 },
          {} as never,
          reply as never
        )
      ).rejects.toMatchObject({ status: 429 })
      expect(reply.header).toHaveBeenCalledWith(
        'Retry-After',
        expect.any(String)
      )
      expect(setAnonymous.execute).toHaveBeenCalledTimes(
        ANON_FAVORITES_PER_IP_PER_DAY
      )
    })

    it('IPv6 agrupa por /64 (endereços da mesma /64 dividem o teto); IPv4 e outras /64 não', () => {
      const limiter = new AnonymousFavoriteLimiter()
      for (let i = 0; i < ANON_FAVORITES_PER_IP_PER_DAY; i++)
        limiter.consume(`2001:db8:1:2:${i.toString(16)}::1`)
      expect(limiter.consume('2001:db8:1:2:ffff:0:0:9').allowed).toBe(false)
      expect(limiter.consume('2001:0db8:0001:0002::7').allowed).toBe(false)
      expect(limiter.consume('2001:db8:1:3::1').allowed).toBe(true)
      expect(limiter.consume('198.51.100.1').allowed).toBe(true)
      expect(ipBucket('198.51.100.1')).toBe('198.51.100.1')
      expect(ipBucket('::ffff:198.51.100.1')).toBe('198.51.100.1')
    })

    it('usa balde próprio: não toca no AuthRateLimiter compartilhado do login', async () => {
      const shared = new AuthRateLimiter()
      const mod = await Test.createTestingModule({
        providers: [
          AnonymousFavoriteLimiter,
          { provide: AuthRateLimiter, useValue: shared }
        ]
      }).compile()
      mod.get(AnonymousFavoriteLimiter).consume('203.0.113.50')
      expect(shared.size()).toBe(0)
    })

    it('o teto é por IP: outro IP não é afetado', async () => {
      const limiter = new AnonymousFavoriteLimiter()
      for (let i = 0; i < ANON_FAVORITES_PER_IP_PER_DAY; i++)
        limiter.consume('198.51.100.1')
      expect(limiter.consume('198.51.100.1').allowed).toBe(false)
      expect(limiter.consume('198.51.100.2').allowed).toBe(true)
    })
  })
})

const randomVisitor = () => '9b1d8e2a-7c3f-4a5b-8d6e-1f0a2b3c4d5e'
