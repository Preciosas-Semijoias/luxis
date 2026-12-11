import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from '@nestjs/common'
import { DataSource } from 'typeorm'
import type { CreateCampaignDto } from '@/modules/campaign/application/dtos/campaign.dto'
import { ArchiveCampaignUseCase } from '@/modules/campaign/application/use-cases/archive-campaign.use-case'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { DuplicateCampaignUseCase } from '@/modules/campaign/application/use-cases/duplicate-campaign.use-case'
import { GetCampaignPageUseCase } from '@/modules/campaign/application/use-cases/get-campaign-page.use-case'
import { GetCampaignUseCase } from '@/modules/campaign/application/use-cases/get-campaign.use-case'
import { ListCampaignPalettesUseCase } from '@/modules/campaign/application/use-cases/list-campaign-palettes.use-case'
import { UpdateCampaignUseCase } from '@/modules/campaign/application/use-cases/update-campaign.use-case'
import {
  CampaignStatus,
  HeaderMode,
  HeroSide
} from '@/modules/campaign/domain/campaign.types'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Campanha contra Postgres REAL: janela única, sobreposição, validações por modo.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 campaign.integration
 */
const d = pgEnabled ? describe : describe.skip

d('Campanha (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const userId = randomUUID() as UUID
  const user = { id: userId } as never
  const NOW = new Date('2026-12-07T12:00:00Z')
  const DAY = 86_400_000
  const day = (n: number) => new Date(NOW.getTime() + n * DAY)

  let create: CreateCampaignUseCase
  let update: UpdateCampaignUseCase
  let get: GetCampaignUseCase
  let page: GetCampaignPageUseCase
  let duplicate: DuplicateCampaignUseCase
  let archive: ArchiveCampaignUseCase
  let palettes: ListCampaignPalettesUseCase

  const dto = (over: Partial<CreateCampaignDto> = {}): CreateCampaignDto =>
    ({
      name: 'Natal 2026',
      startsAt: day(1),
      endsAt: day(10),
      palette: 'vinho',
      headerMode: HeaderMode.TEXT,
      title: 'Natal Preciosas Semijoias',
      ...over
    }) as CreateCampaignDto

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    const repo = new CampaignTypeOrmRepository(ds)
    const media = {
      assertOwnUrl: () => undefined,
      deleteByPublicUrl: async () => undefined
    } as never
    create = new CreateCampaignUseCase(repo, media)
    update = new UpdateCampaignUseCase(repo, media)
    get = new GetCampaignUseCase(repo)
    page = new GetCampaignPageUseCase(repo)
    duplicate = new DuplicateCampaignUseCase(repo)
    archive = new ArchiveCampaignUseCase(repo)
    palettes = new ListCampaignPalettesUseCase()
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM campaigns`)
  })

  it('cria e lê: slug do nome, estado calculado, foco padrão 50', async () => {
    const c = await create.execute(user, dto(), NOW)
    expect(c).toMatchObject({
      name: 'Natal 2026',
      slug: 'natal-2026',
      status: CampaignStatus.SCHEDULED,
      palette: 'vinho',
      headerMode: HeaderMode.TEXT,
      desktopFocusX: 50,
      desktopFocusY: 50,
      archived: false
    })
    expect((await get.execute(c.id as UUID, NOW)).id).toBe(c.id)
  })

  it('slug é único: sufixo numérico', async () => {
    await create.execute(user, dto(), NOW)
    const b = await create.execute(
      user,
      dto({ startsAt: day(20), endsAt: day(30) }),
      NOW
    )
    expect(b.slug).toBe('natal-2026-2')
  })

  it('get de id inexistente é 404', async () => {
    await expect(get.execute(randomUUID() as UUID, NOW)).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  describe('sobreposição de janelas', () => {
    beforeEach(async () => {
      await create.execute(
        user,
        dto({ name: 'A', startsAt: day(5), endsAt: day(10) }),
        NOW
      )
    })
    const conflict = async (p: Promise<unknown>) => {
      const err = await p.then(
        () => null,
        (e) => e
      )
      expect(err).toBeInstanceOf(ConflictException)
      expect((err as ConflictException).getResponse()).toMatchObject({
        code: 'CAMPAIGN_OVERLAP',
        name: 'A'
      })
    }

    it('recusa janela que cruza o início', async () => {
      await conflict(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(1), endsAt: day(6) }),
          NOW
        )
      )
    })
    it('recusa janela que cruza o fim', async () => {
      await conflict(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(9), endsAt: day(15) }),
          NOW
        )
      )
    })
    it('recusa janela que contém a outra', async () => {
      await conflict(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(1), endsAt: day(20) }),
          NOW
        )
      )
    })
    it('recusa janela contida na outra', async () => {
      await conflict(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(6), endsAt: day(7) }),
          NOW
        )
      )
    })
    it('aceita fim == início (fim exclusivo), dos dois lados', async () => {
      await expect(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(10), endsAt: day(12) }),
          NOW
        )
      ).resolves.toBeDefined()
      await expect(
        create.execute(
          user,
          dto({ name: 'C', startsAt: day(2), endsAt: day(5) }),
          NOW
        )
      ).resolves.toBeDefined()
    })
    it('arquivada não conta', async () => {
      const [a] = (await page.execute({ archived: false }, NOW)).items
      await archive.execute(a.id as UUID, NOW)
      await expect(
        create.execute(
          user,
          dto({ name: 'B', startsAt: day(5), endsAt: day(10) }),
          NOW
        )
      ).resolves.toBeDefined()
    })
    it('editar a janela para cruzar também é recusado; editar a si mesma não conflita', async () => {
      const b = await create.execute(
        user,
        dto({ name: 'B', startsAt: day(20), endsAt: day(25) }),
        NOW
      )
      await conflict(update.execute(b.id as UUID, { startsAt: day(8) }, NOW))
      const a = (await page.execute({}, NOW)).items.find((i) => i.name === 'A')!
      await expect(
        update.execute(a.id as UUID, { endsAt: day(11) }, NOW)
      ).resolves.toMatchObject({ name: 'A' })
    })
    it('duas criações simultâneas na mesma janela: só uma passa', async () => {
      const r = await Promise.allSettled([
        create.execute(
          user,
          dto({ name: 'X', startsAt: day(40), endsAt: day(45) }),
          NOW
        ),
        create.execute(
          user,
          dto({ name: 'Y', startsAt: day(41), endsAt: day(44) }),
          NOW
        )
      ])
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
      expect(r.filter((x) => x.status === 'rejected')).toHaveLength(1)
    })
  })

  describe('validações por modo', () => {
    const bad = (over: Partial<CreateCampaignDto>) =>
      expect(create.execute(user, dto(over), NOW)).rejects.toBeInstanceOf(
        BadRequestException
      )

    it('TEXT exige título', () => bad({ title: undefined }))
    it('BANNER exige as duas imagens', async () => {
      await bad({
        headerMode: HeaderMode.BANNER,
        desktopImageUrl: 'https://x/a.jpg'
      })
      await bad({
        headerMode: HeaderMode.BANNER,
        mobileImageUrl: 'https://x/a.jpg'
      })
      await expect(
        create.execute(
          user,
          dto({
            headerMode: HeaderMode.BANNER,
            desktopImageUrl: 'https://x/a.jpg',
            mobileImageUrl: 'https://x/b.jpg'
          }),
          NOW
        )
      ).resolves.toMatchObject({ headerMode: HeaderMode.BANNER })
    })
    it('HERO exige o lado', async () => {
      await bad({ headerMode: HeaderMode.HERO })
      await expect(
        create.execute(
          user,
          dto({ headerMode: HeaderMode.HERO, heroSide: HeroSide.LEFT }),
          NOW
        )
      ).resolves.toMatchObject({ heroSide: HeroSide.LEFT })
    })
    it('fim depois do início', () => bad({ startsAt: day(5), endsAt: day(5) }))
    it('paleta fora do catálogo é recusada', () =>
      bad({ palette: 'rosa-choque' as never }))
    it('foco fora de 0-100 é recusado', () => bad({ desktopFocusX: 101 }))
    it('altura da imagem fora de 120–900 px é recusada', async () => {
      await bad({ desktopHeight: 119 })
      await bad({ desktopHeight: 901 })
      await bad({ mobileHeight: 50 })
      await bad({ mobileHeight: 400.5 })
    })
    it('altura da imagem: padrão 420 (computador) e 360 (celular); grava a escolhida', async () => {
      const a = await create.execute(user, dto(), NOW)
      expect(a).toMatchObject({ desktopHeight: 420, mobileHeight: 360 })
      const b = await create.execute(
        user,
        dto({
          startsAt: day(20),
          endsAt: day(30),
          desktopHeight: 300,
          mobileHeight: 240
        }),
        NOW
      )
      expect(b).toMatchObject({ desktopHeight: 300, mobileHeight: 240 })
      const edited = await update.execute(
        b.id as UUID,
        { title: 'Outro título' },
        NOW
      )
      expect(edited).toMatchObject({ desktopHeight: 300, mobileHeight: 240 })
      const changed = await update.execute(
        b.id as UUID,
        { desktopHeight: 500 },
        NOW
      )
      expect(changed).toMatchObject({ desktopHeight: 500, mobileHeight: 240 })
    })
    it('home_* e textos opcionais ficam nulos', async () => {
      const c = await create.execute(user, dto(), NOW)
      expect(c).toMatchObject({
        homeTitle: null,
        homeText: null,
        subtitle: null,
        buttonLabel: null
      })
    })
  })

  it('editar troca campos e mantém o resto', async () => {
    const c = await create.execute(user, dto(), NOW)
    const u = await update.execute(
      c.id as UUID,
      { palette: 'oceano', subtitle: 'Frase' },
      NOW
    )
    expect(u).toMatchObject({
      palette: 'oceano',
      subtitle: 'Frase',
      title: 'Natal Preciosas Semijoias',
      name: 'Natal 2026'
    })
  })

  it('editar para um modo inválido (BANNER sem imagens) é recusado', async () => {
    const c = await create.execute(user, dto(), NOW)
    await expect(
      update.execute(c.id as UUID, { headerMode: HeaderMode.BANNER }, NOW)
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  describe('lista', () => {
    it('filtra por estado e esconde arquivadas por padrão', async () => {
      await create.execute(
        user,
        dto({ name: 'Passada', startsAt: day(-20), endsAt: day(-10) }),
        NOW
      )
      await create.execute(
        user,
        dto({ name: 'Agora', startsAt: day(-1), endsAt: day(3) }),
        NOW
      )
      await create.execute(
        user,
        dto({ name: 'Futura', startsAt: day(10), endsAt: day(20) }),
        NOW
      )
      const all = await page.execute({}, NOW)
      expect(all.total).toBe(3)
      const active = await page.execute({ status: CampaignStatus.ACTIVE }, NOW)
      expect(active.items.map((i) => i.name)).toEqual(['Agora'])
      const ended = await page.execute({ status: CampaignStatus.ENDED }, NOW)
      expect(ended.items.map((i) => i.name)).toEqual(['Passada'])
      const old = (await page.execute({ q: 'pass' }, NOW)).items[0]
      await archive.execute(old.id as UUID, NOW)
      expect((await page.execute({}, NOW)).total).toBe(2)
      const arch = await page.execute({ archived: true }, NOW)
      expect(arch.items.map((i) => i.name)).toEqual(['Passada'])
      expect(arch.items[0].archived).toBe(true)
    })
  })

  describe('arquivar', () => {
    it('ativa → 409 CAMPAIGN_NOT_ARCHIVABLE', async () => {
      const c = await create.execute(
        user,
        dto({ startsAt: day(-1), endsAt: day(3) }),
        NOW
      )
      const err = await archive.execute(c.id as UUID, NOW).then(
        () => null,
        (e) => e
      )
      expect(err).toBeInstanceOf(ConflictException)
      expect((err as ConflictException).getResponse()).toMatchObject({
        code: 'CAMPAIGN_NOT_ARCHIVABLE'
      })
    })
    it('agendada e encerrada arquivam', async () => {
      const f = await create.execute(
        user,
        dto({ name: 'F', startsAt: day(10), endsAt: day(12) }),
        NOW
      )
      const e = await create.execute(
        user,
        dto({ name: 'E', startsAt: day(-10), endsAt: day(-5) }),
        NOW
      )
      expect((await archive.execute(f.id as UUID, NOW)).archived).toBe(true)
      expect((await archive.execute(e.id as UUID, NOW)).archived).toBe(true)
    })
  })

  it('duplicar devolve rascunho "(cópia)" com datas vazias e não grava', async () => {
    const c = await create.execute(
      user,
      dto({
        headerMode: HeaderMode.HERO,
        heroSide: HeroSide.RIGHT,
        homeTitle: 'Oi'
      }),
      NOW
    )
    const draft = await duplicate.execute(c.id as UUID)
    expect(draft).toMatchObject({
      name: 'Natal 2026 (cópia)',
      startsAt: null,
      endsAt: null,
      palette: 'vinho',
      headerMode: HeaderMode.HERO,
      heroSide: HeroSide.RIGHT,
      homeTitle: 'Oi'
    })
    expect((await page.execute({}, NOW)).total).toBe(1)
  })

  it('lista as paletas com chave, rótulo e tokens', () => {
    const list = palettes.execute()
    expect(list).toHaveLength(14)
    expect(list[0]).toMatchObject({ key: 'padrao', label: 'Padrão' })
    expect(list[0].tokens.primary).toBe('#3c7170')
  })

  it('CHECKs do banco: janela e foco valem mesmo fora da API', async () => {
    await expect(
      ds.query(
        `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,created_by)
         VALUES (uuid_generate_v4(),'x','x',now(),now(),'padrao','TEXT',$1)`,
        [userId]
      )
    ).rejects.toThrow()
    await expect(
      ds.query(
        `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,desktop_focus_x,created_by)
         VALUES (uuid_generate_v4(),'y','y',now(),now()+interval '1 day','padrao','TEXT',101,$1)`,
        [userId]
      )
    ).rejects.toThrow()
  })
})
