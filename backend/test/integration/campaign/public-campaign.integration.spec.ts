import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { GetActiveCampaignUseCase } from '@/modules/campaign/application/use-cases/get-active-campaign.use-case'
import { ArchiveCampaignUseCase } from '@/modules/campaign/application/use-cases/archive-campaign.use-case'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { HeaderMode, HeroSide } from '@/modules/campaign/domain/campaign.types'
import {
  PALETTES,
  paletteTokensToCssVars
} from '@/modules/campaign/domain/palettes'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Campanha ativa pública (só dados públicos, tema resolvido no backend):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 public-campaign
 */
const d = pgEnabled ? describe : describe.skip

d('Campanha ativa pública (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let active: GetActiveCampaignUseCase
  let create: CreateCampaignUseCase
  let archive: ArchiveCampaignUseCase
  const userId = randomUUID() as UUID
  const user = { id: userId } as never
  const NOW = new Date('2026-12-07T12:00:00Z')
  const DAY = 86_400_000
  const day = (n: number) => new Date(NOW.getTime() + n * DAY)
  const mk = (
    name: string,
    s: number,
    e: number,
    over: Record<string, unknown> = {}
  ) =>
    create.execute(
      user,
      {
        name,
        startsAt: day(s),
        endsAt: day(e),
        palette: 'vinho',
        headerMode: HeaderMode.TEXT,
        title: 'T',
        ...over
      } as never,
      NOW
    )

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
    archive = new ArchiveCampaignUseCase(repo)
    active = new GetActiveCampaignUseCase(repo)
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM campaigns`)
  })

  it('sem campanha ativa: null', async () => {
    expect(await active.execute(NOW)).toBeNull()
  })

  it('agendada, encerrada e arquivada não aparecem', async () => {
    await mk('Futura', 1, 5)
    await mk('Passada', -10, -5)
    const arq = await mk('Arq', 20, 30)
    await archive.execute(arq.id as UUID, NOW)
    expect(await active.execute(NOW)).toBeNull()
  })

  it('limites: início inclusivo, fim exclusivo', async () => {
    await mk('A', 0, 5)
    expect(await active.execute(NOW)).toMatchObject({ name: 'A' })
    expect(await active.execute(day(5))).toBeNull()
    expect(await active.execute(new Date(day(5).getTime() - 1))).toMatchObject({
      name: 'A'
    })
  })

  it('devolve os dados públicos com theme resolvido pelo backend', async () => {
    await mk('Natal 2026', -1, 5, {
      headerMode: HeaderMode.HERO,
      heroSide: HeroSide.RIGHT,
      title: 'Natal',
      subtitle: 'Ofertas',
      buttonLabel: 'Ver ofertas',
      desktopImageUrl: 'https://cdn.example.test/campaigns/a.jpg',
      desktopFocusX: 30,
      desktopFocusY: 70,
      desktopHeight: 300,
      mobileHeight: 240,
      mobileImageUrl: 'https://cdn.example.test/campaigns/b.jpg',
      homeTitle: 'Presentes',
      homeText: 'Texto da home',
      homeDesktopImageUrl: 'https://cdn.example.test/campaigns/h.jpg'
    })
    const c = await active.execute(NOW)
    expect(c).toEqual({
      slug: 'natal-2026',
      name: 'Natal 2026',
      headerMode: HeaderMode.HERO,
      heroSide: HeroSide.RIGHT,
      title: 'Natal',
      subtitle: 'Ofertas',
      buttonLabel: 'Ver ofertas',
      desktopImage: {
        url: 'https://cdn.example.test/campaigns/a.jpg',
        focusX: 30,
        focusY: 70,
        height: 300
      },
      mobileImage: {
        url: 'https://cdn.example.test/campaigns/b.jpg',
        focusX: 50,
        focusY: 50,
        height: 240
      },
      home: {
        title: 'Presentes',
        text: 'Texto da home',
        desktopImage: 'https://cdn.example.test/campaigns/h.jpg',
        mobileImage: null
      },
      theme: paletteTokensToCssVars('vinho'),
      endsAt: day(5)
    })
  })

  it('nunca expõe created_by, id nem datas de criação', async () => {
    await mk('A', -1, 5)
    const c = (await active.execute(NOW)) as unknown as Record<string, unknown>
    for (const k of [
      'id',
      'createdBy',
      'createdAt',
      'created_by',
      'archivedAt',
      'palette',
      'startsAt'
    ])
      expect(c).not.toHaveProperty(k)
  })

  it('theme só tem chaves --color-* com #rrggbb do catálogo fechado', async () => {
    for (const key of Object.keys(PALETTES)) {
      await ds.query(`DELETE FROM campaigns`)
      await mk(`P ${key}`, -1, 5, { palette: key })
      const c = await active.execute(NOW)
      expect(c?.theme).toEqual(paletteTokensToCssVars(key as never))
      for (const [k, v] of Object.entries(c!.theme)) {
        expect(k).toMatch(/^--color-[a-z-]+$/)
        expect(v).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })

  it('imagem ausente vira null (cai no modo texto no site)', async () => {
    await mk('A', -1, 5)
    expect(await active.execute(NOW)).toMatchObject({
      desktopImage: null,
      mobileImage: null
    })
  })

  it('palette inválida gravada à força cai no padrão (nunca derruba nem vaza valor livre)', async () => {
    await mk('A', -1, 5)
    await ds.query(`UPDATE campaigns SET palette = '</style><script>'`)
    const c = await active.execute(NOW)
    expect(c?.theme).toEqual(paletteTokensToCssVars('padrao'))
  })
})
