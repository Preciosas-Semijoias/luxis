import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { PreviewCampaignWindowUseCase } from '@/modules/campaign/application/use-cases/preview-campaign-window.use-case'
import { UpdateCampaignUseCase } from '@/modules/campaign/application/use-cases/update-campaign.use-case'
import { HeaderMode } from '@/modules/campaign/domain/campaign.types'
import { CampaignTypeOrmRepository } from '@/modules/campaign/infra/campaign.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Vínculo de ofertas a campanha e estender/encurtar, em Postgres REAL.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 campaign-links
 */
const d = pgEnabled ? describe : describe.skip

d('Campanha: ofertas ligadas e janela (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const userId = randomUUID() as UUID
  const user = { id: userId } as never
  const NOW = new Date('2026-12-07T12:00:00Z')
  const DAY = 86_400_000
  const day = (n: number) => new Date(NOW.getTime() + n * DAY)
  let create: CreateCampaignUseCase
  let update: UpdateCampaignUseCase
  let preview: PreviewCampaignWindowUseCase

  const mk = (name: string, s: number, e: number) =>
    create.execute(
      user,
      {
        name,
        startsAt: day(s),
        endsAt: day(e),
        palette: 'vinho',
        headerMode: HeaderMode.TEXT,
        title: 'T'
      } as never,
      NOW
    )

  const promo = async (
    campaignId: string | null,
    s: number,
    e: number,
    endedAt: Date | null = null
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO promotions (id,name,kind,starts_at,ends_at,ended_at,created_by,campaign_id)
       VALUES ($1,'P','PERCENT_OFF',$2,$3,$4,$5,$6)`,
      [id, day(s), day(e), endedAt, userId, campaignId]
    )
    return id
  }
  const rule = async (
    campaignId: string | null,
    s: number,
    e: number,
    code: string | null = null,
    endedAt: Date | null = null
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO cart_rules (id,name,kind,code,starts_at,ends_at,ended_at,params,created_by,campaign_id,per_customer_uses)
       VALUES ($1,'R','ORDER_DISCOUNT',$2,$3,$4,$5,'{"mode":"PERCENT","value":"10"}',$6,$7,$8)`,
      [id, code, day(s), day(e), endedAt, userId, campaignId, code ? 1 : null]
    )
    return id
  }
  const promoRow = async (id: string) =>
    (
      await ds.query(
        `SELECT starts_at, ends_at, ended_at, campaign_id FROM promotions WHERE id=$1`,
        [id]
      )
    )[0]
  const ruleRow = async (id: string) =>
    (
      await ds.query(
        `SELECT starts_at, ends_at, ended_at, campaign_id FROM cart_rules WHERE id=$1`,
        [id]
      )
    )[0]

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
    preview = new PreviewCampaignWindowUseCase(repo)
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM promotions`)
    await ds.query(`DELETE FROM cart_rules`)
    await ds.query(`DELETE FROM campaigns`)
  })

  it('FK ON DELETE SET NULL: apagar a campanha deixa as ofertas soltas', async () => {
    const c = await mk('A', 1, 10)
    const p = await promo(c.id, 2, 5)
    const r = await rule(c.id, 2, 5)
    await ds.query(`DELETE FROM campaigns WHERE id=$1`, [c.id])
    expect((await promoRow(p)).campaign_id).toBeNull()
    expect((await ruleRow(r)).campaign_id).toBeNull()
  })

  describe('preview', () => {
    it('lista encerramentos, estendíveis e conflito (regra sem código também entra)', async () => {
      const c = await mk('A', 1, 10)
      await mk('B', 20, 30)
      const pPassa = await promo(c.id, 2, 10)
      const rSemCodigo = await rule(c.id, 3, 10)
      const res = await preview.execute(c.id as UUID, {
        startsAt: day(1),
        endsAt: day(6)
      })
      expect(res.shorten.map((o) => o.id).sort()).toEqual(
        [pPassa, rSemCodigo].sort()
      )
      expect(res.shorten.find((o) => o.id === rSemCodigo)?.kind).toBe(
        'cart-rule'
      )
      expect(res.conflict).toBeNull()
      const ext = await preview.execute(c.id as UUID, {
        startsAt: day(1),
        endsAt: day(15)
      })
      expect(ext.extendable.map((o) => o.id).sort()).toEqual(
        [pPassa, rSemCodigo].sort()
      )
      const conf = await preview.execute(c.id as UUID, {
        startsAt: day(1),
        endsAt: day(25)
      })
      expect(conf.conflict).toMatchObject({ name: 'B' })
    })
  })

  describe('encurtar', () => {
    it('reescreve ends_at das ofertas que passam, nunca ended_at; encerrada à mão continua', async () => {
      const c = await mk('A', 1, 10)
      const manual = day(4)
      const pPassa = await promo(c.id, 2, 10)
      const pDentro = await promo(c.id, 2, 5)
      const pManual = await promo(c.id, 2, 10, manual)
      const rPassa = await rule(c.id, 2, 10, 'CODIGO')
      await update.execute(c.id as UUID, { endsAt: day(6) }, NOW)
      expect((await promoRow(pPassa)).ends_at).toEqual(day(6))
      expect((await promoRow(pPassa)).ended_at).toBeNull()
      expect((await promoRow(pDentro)).ends_at).toEqual(day(5))
      const m = await promoRow(pManual)
      expect(m.ends_at).toEqual(day(10))
      expect(m.ended_at).toEqual(manual)
      expect((await ruleRow(rPassa)).ends_at).toEqual(day(6))
    })

    it('unlinkOffers desliga do vínculo e mantém as datas', async () => {
      const c = await mk('A', 1, 10)
      const p1 = await promo(c.id, 2, 10)
      const p2 = await promo(c.id, 2, 10)
      await update.execute(
        c.id as UUID,
        {
          endsAt: day(6),
          unlinkOffers: [{ kind: 'promotion', id: p1 }]
        } as never,
        NOW
      )
      expect(await promoRow(p1)).toMatchObject({
        campaign_id: null,
        ends_at: day(10)
      })
      expect(await promoRow(p2)).toMatchObject({
        campaign_id: c.id,
        ends_at: day(6)
      })
    })

    it('oferta inteiramente fora da nova janela é desligada (datas mantidas)', async () => {
      const c = await mk('A', 1, 10)
      const tarde = await promo(c.id, 8, 10)
      await update.execute(c.id as UUID, { endsAt: day(5) }, NOW)
      expect(await promoRow(tarde)).toMatchObject({
        campaign_id: null,
        starts_at: day(8),
        ends_at: day(10)
      })
    })

    it('encurtar o início reescreve starts_at das ofertas que começavam antes', async () => {
      const c = await mk('A', 1, 10)
      const p = await promo(c.id, 1, 10)
      await update.execute(c.id as UUID, { startsAt: day(3) }, NOW)
      expect((await promoRow(p)).starts_at).toEqual(day(3))
    })
  })

  describe('estender e reabrir', () => {
    it('só reescreve as escolhidas em extendOffers', async () => {
      const c = await mk('A', 1, 10)
      const escolhida = await promo(c.id, 2, 10)
      const outra = await promo(c.id, 2, 10)
      const antes = await promo(c.id, 2, 8)
      await update.execute(
        c.id as UUID,
        {
          endsAt: day(15),
          extendOffers: [{ kind: 'promotion', id: escolhida }]
        } as never,
        NOW
      )
      expect((await promoRow(escolhida)).ends_at).toEqual(day(15))
      expect((await promoRow(outra)).ends_at).toEqual(day(10))
      expect((await promoRow(antes)).ends_at).toEqual(day(8))
    })

    it('oferta encerrada à mão não reabre ao estender, mesmo escolhida', async () => {
      const c = await mk('A', 1, 10)
      const m = await promo(c.id, 2, 10, day(5))
      await update.execute(
        c.id as UUID,
        {
          endsAt: day(15),
          extendOffers: [{ kind: 'promotion', id: m }]
        } as never,
        NOW
      )
      expect(await promoRow(m)).toMatchObject({
        ends_at: day(10),
        ended_at: day(5)
      })
    })

    it('estender não cruza a próxima campanha (409) e nada é reescrito', async () => {
      const c = await mk('A', 1, 10)
      await mk('B', 12, 20)
      const p = await promo(c.id, 2, 10)
      const err = await update
        .execute(
          c.id as UUID,
          {
            endsAt: day(15),
            extendOffers: [{ kind: 'promotion', id: p }]
          } as never,
          NOW
        )
        .then(
          () => null,
          (e) => e
        )
      expect(err).toBeInstanceOf(ConflictException)
      expect((await promoRow(p)).ends_at).toEqual(day(10))
    })

    it('reabrir campanha encerrada: estender ends_at se nenhuma outra tomou o lugar', async () => {
      const c = await mk('A', -10, -2)
      const reaberta = await update.execute(
        c.id as UUID,
        { endsAt: day(5) },
        NOW
      )
      expect(reaberta.status).toBe('ACTIVE')
    })

    it('transação desfaz tudo se uma reescrita falha', async () => {
      const c = await mk('A', 1, 10)
      const p = await promo(c.id, 2, 10)
      // ofertas ligadas que passam da janela: uma trava (trigger) força falha na segunda
      await ds.query(
        `CREATE OR REPLACE FUNCTION fail_rule() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql`
      )
      const r = await rule(c.id, 2, 10)
      await ds.query(
        `CREATE TRIGGER trg_fail BEFORE UPDATE ON cart_rules FOR EACH ROW EXECUTE FUNCTION fail_rule()`
      )
      await expect(
        update.execute(c.id as UUID, { endsAt: day(6) }, NOW)
      ).rejects.toBeDefined()
      await ds.query(`DROP TRIGGER trg_fail ON cart_rules`)
      expect((await promoRow(p)).ends_at).toEqual(day(10))
      expect((await ruleRow(r)).ends_at).toEqual(day(10))
      const camp = await ds.query(`SELECT ends_at FROM campaigns WHERE id=$1`, [
        c.id
      ])
      expect(camp[0].ends_at).toEqual(day(10))
    })
  })

  it('arquivar mantém os vínculos', async () => {
    const c = await mk('A', 1, 10)
    const p = await promo(c.id, 2, 5)
    await ds.query(`UPDATE campaigns SET archived_at = now() WHERE id=$1`, [
      c.id
    ])
    expect((await promoRow(p)).campaign_id).toBe(c.id)
  })
})
