import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import { CartRuleAdminTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule-admin.typeorm.repository'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { HeaderMode } from '@/modules/campaign/domain/campaign.types'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { PromotionKind } from '@/modules/promotion/domain/promotion.types'
import { PromotionAdminTypeOrmRepository } from '@/modules/promotion/infra/promotion-admin.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Promoção e regra de carrinho ligadas a uma campanha ficam dentro da janela
 * dela (409 OFFER_OUTSIDE_CAMPAIGN_WINDOW), sem campanha nada muda.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 offer-campaign-link
 */
const d = pgEnabled ? describe : describe.skip

d('Oferta ligada a campanha (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let promos: PromotionAdminTypeOrmRepository
  let rules: CartRuleAdminTypeOrmRepository
  let campaignId: string
  const userId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const categoryId = randomUUID() as UUID
  const NOW = new Date('2026-12-07T12:00:00Z')
  const DAY = 86_400_000
  const day = (n: number) => new Date(NOW.getTime() + n * DAY)

  const promo = (s: number, e: number, campaign: string | null = campaignId) =>
    promos.create({
      name: 'P',
      kind: PromotionKind.PERCENT_OFF,
      startsAt: day(s),
      endsAt: day(e),
      createdBy: userId,
      campaignId: campaign as UUID | null,
      targets: [
        { productModelId: null, categoryId: null, value: '10', unitLimit: null }
      ]
    })
  const rule = (
    s: number,
    e: number,
    campaign: string | null = campaignId,
    code: string | null = null
  ) =>
    rules.create({
      name: 'R',
      kind: CartRuleKind.ORDER_DISCOUNT,
      code,
      startsAt: day(s),
      endsAt: day(e),
      scope: { models: [], categories: [], all: true },
      excludePromoted: false,
      stackable: true,
      priority: 100,
      maxUses: null,
      perCustomerUses: code ? 1 : null,
      firstPurchaseOnly: false,
      minOrderTotal: null,
      minItems: null,
      params: { discountKind: 'PERCENT', value: '10.00' },
      customerIds: [],
      campaignId: campaign as UUID | null,
      createdBy: userId
    })
  const outside = async (p: Promise<unknown>) => {
    const err = await p.then(
      () => null,
      (e) => e
    )
    expect(err).toBeInstanceOf(ConflictException)
    const body = (err as ConflictException).getResponse() as Record<
      string,
      unknown
    >
    expect(body).toMatchObject({ code: 'OFFER_OUTSIDE_CAMPAIGN_WINDOW' })
    expect(new Date(body.campaignStartsAt as string)).toEqual(day(1))
    expect(new Date(body.campaignEndsAt as string)).toEqual(day(10))
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug) VALUES ($1,'Anel',$2,100,'foto','anel')`,
      [modelId, categoryId]
    )
    promos = new PromotionAdminTypeOrmRepository(ds)
    rules = new CartRuleAdminTypeOrmRepository(ds)
    const campaigns = new CampaignTypeOrmRepository(ds)
    const c = await new CreateCampaignUseCase(campaigns, {
      assertOwnUrl: () => undefined
    } as never).execute(
      { id: userId } as never,
      {
        name: 'Natal',
        startsAt: day(1),
        endsAt: day(10),
        palette: 'vinho',
        headerMode: HeaderMode.TEXT,
        title: 'T'
      } as never,
      NOW
    )
    campaignId = c.id
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM promotions`)
    await ds.query(`DELETE FROM cart_rules`)
  })

  describe('promoção', () => {
    it('dentro da janela: grava campaignId e a leitura traz o nome da campanha', async () => {
      const id = await promo(1, 10)
      expect(await promos.findById(id)).toMatchObject({
        campaignId,
        campaignName: 'Natal'
      })
    })
    it('janela igual à da campanha vale (fim exclusivo)', async () => {
      await expect(promo(1, 10)).resolves.toBeDefined()
    })
    it('passa do fim ou começa antes: 409 com a janela da campanha', async () => {
      await outside(promo(2, 11))
      await outside(promo(0, 5))
    })
    it('sem campanha nada muda e campaignId vem nulo', async () => {
      const id = await promo(-5, 100, null)
      expect(await promos.findById(id)).toMatchObject({
        campaignId: null,
        campaignName: null
      })
    })
    it('editar datas de promoção ligada também respeita a janela', async () => {
      const id = await promo(3, 5)
      await outside(promos.update(id, { endsAt: day(12) }, NOW))
      await expect(
        promos.update(id, { endsAt: day(9) }, NOW)
      ).resolves.toBeUndefined()
    })
    it('ligar uma promoção existente fora da janela é recusado; desligar (null) sempre pode', async () => {
      const id = await promo(20, 30, null)
      await outside(promos.update(id, { campaignId: campaignId as UUID }, NOW))
      const dentro = await promo(2, 4)
      await promos.update(dentro, { campaignId: null }, NOW)
      expect((await promos.findById(dentro))?.campaignId).toBeNull()
    })
    it('campanha inexistente: 409/400 e nada gravado', async () => {
      await expect(promo(2, 4, randomUUID())).rejects.toBeDefined()
      expect((await ds.query(`SELECT 1 FROM promotions`)).length).toBe(0)
    })
    it('lista filtra por campanha', async () => {
      const a = await promo(2, 4)
      await promo(2, 4, null)
      const page = await promos.findPage(
        { campaignId: campaignId as UUID, page: 1, limit: 10 },
        NOW
      )
      expect(page.items.map((i) => i.id)).toEqual([a])
    })
  })

  describe('regra de carrinho', () => {
    it('dentro da janela: grava campaignId e traz o nome (com e sem código)', async () => {
      const auto = await rule(2, 5)
      const cupom = await rule(2, 5, campaignId, 'NATAL10')
      expect(await rules.findById(auto)).toMatchObject({
        campaignId,
        campaignName: 'Natal'
      })
      expect(await rules.findById(cupom)).toMatchObject({
        campaignId,
        campaignName: 'Natal'
      })
    })
    it('regra automática (sem código) fora da janela: 409', async () => {
      await outside(rule(2, 11))
      await outside(rule(0, 5, campaignId, 'X1'))
    })
    it('sem campanha nada muda', async () => {
      const id = await rule(-5, 100, null)
      expect(await rules.findById(id)).toMatchObject({
        campaignId: null,
        campaignName: null
      })
    })
    it('editar o fim de regra ligada respeita a janela; desligar pode', async () => {
      const id = await rule(2, 5)
      await outside(rules.update(id, { endsAt: day(12) }, NOW))
      await rules.update(id, { campaignId: null }, NOW)
      expect((await rules.findById(id))?.campaignId).toBeNull()
    })
    it('lista filtra por campanha', async () => {
      const a = await rule(2, 5)
      await rule(2, 5, null)
      const page = await rules.findPage(
        { campaignId: campaignId as UUID, page: 1, limit: 10 },
        NOW
      )
      expect(page.items.map((i) => i.id)).toEqual([a])
    })
  })
})
