import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { randomUUID, type UUID } from 'crypto'
import type { DataSource, EntityManager } from 'typeorm'
import type { PromotionKind } from '@/modules/promotion/domain/promotion.types'
import type {
  PromotionAdminRepository,
  PromotionPageFilter,
  PromotionTargetView,
  PromotionTargetWrite,
  PromotionView
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { assertOfferInsideCampaign } from '@/shared/infra/persistence/typeorm/campaign-link'
import { likeTerm } from '@/shared/infra/persistence/typeorm/page-helpers'

interface RawPromotion {
  id: string
  name: string
  kind: string
  starts_at: Date
  ends_at: Date
  ended_at: Date | null
  created_by: string
  created_at: Date
  campaign_id: string | null
  campaign_name: string | null
}

interface RawTarget {
  id: string
  promotion_id: string
  product_model_id: string | null
  model_name: string | null
  base_price: string | null
  category_id: string | null
  category_name: string | null
  value: string
  unit_limit: number | null
  units_consumed: number
  reserved: number
}

/**
 * Mesmo estado de `computePromotionStatus`, em SQL (para filtrar e paginar).
 * $1 = agora (timestamptz). Mudar uma regra aqui exige mudar lá.
 */
const STATUS_SQL = `CASE
  WHEN p.ended_at IS NOT NULL OR p.ends_at <= $1 THEN 'ENDED'
  WHEN p.starts_at > $1 THEN 'SCHEDULED'
  WHEN EXISTS (SELECT 1 FROM promotion_targets t WHERE t.promotion_id = p.id)
   AND NOT EXISTS (
     SELECT 1 FROM promotion_targets t
      WHERE t.promotion_id = p.id
        AND (t.unit_limit IS NULL OR t.units_consumed < t.unit_limit))
  THEN 'EXHAUSTED'
  ELSE 'ACTIVE'
END`

@Injectable()
export class PromotionAdminTypeOrmRepository
  implements PromotionAdminRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async create(input: {
    name: string
    kind: PromotionKind
    startsAt: Date
    endsAt: Date
    createdBy: UUID
    campaignId?: UUID | null
    targets: PromotionTargetWrite[]
  }): Promise<UUID> {
    const id = randomUUID() as UUID
    await this.dataSource.transaction(async (m) => {
      if (input.campaignId) {
        await assertOfferInsideCampaign(
          m,
          input.campaignId,
          input.startsAt,
          input.endsAt
        )
      }
      await m.query(
        `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by, campaign_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          input.name,
          input.kind,
          input.startsAt,
          input.endsAt,
          input.createdBy,
          input.campaignId ?? null
        ]
      )
      for (const t of input.targets) await this.insertTarget(m, id, t, 0)
    })
    return id
  }

  async update(
    id: UUID,
    patch: {
      name?: string
      kind?: PromotionKind
      startsAt?: Date
      endsAt?: Date
      campaignId?: UUID | null
      targets?: PromotionTargetWrite[]
    },
    now: Date = new Date()
  ): Promise<void> {
    await this.dataSource.transaction(async (m) => {
      const [current] = (await m.query(
        `SELECT kind, starts_at, ends_at, ended_at, campaign_id FROM promotions WHERE id = $1 FOR UPDATE`,
        [id]
      )) as {
        kind: string
        starts_at: Date
        ends_at: Date
        ended_at: Date | null
        campaign_id: string | null
      }[]
      if (!current) throw new NotFoundException('Promoção não encontrada.')
      await this.assertEditable(m, id, current, patch, now)
      const campaignId =
        patch.campaignId !== undefined ? patch.campaignId : current.campaign_id
      if (
        campaignId &&
        (patch.campaignId !== undefined ||
          patch.startsAt !== undefined ||
          patch.endsAt !== undefined)
      ) {
        await assertOfferInsideCampaign(
          m,
          campaignId,
          patch.startsAt ?? current.starts_at,
          patch.endsAt ?? current.ends_at
        )
      }
      const kindChanged =
        patch.kind !== undefined && patch.kind !== current.kind
      // Os gatilhos conferem tipo x alvos: ao trocar o tipo, os alvos saem e
      // voltam (mesmos ids, mesmo consumido) depois do novo tipo.
      let consumed = new Map<string, number>()
      if (kindChanged && patch.targets) {
        const rows = (await m.query(
          `SELECT id, units_consumed FROM promotion_targets WHERE promotion_id = $1`,
          [id]
        )) as { id: string; units_consumed: number }[]
        consumed = new Map(rows.map((r) => [r.id, r.units_consumed]))
        await m.query(`DELETE FROM promotion_targets WHERE promotion_id = $1`, [
          id
        ])
      }

      const sets: string[] = []
      const params: unknown[] = [id]
      const set = (column: string, value: unknown) => {
        params.push(value)
        sets.push(`${column} = $${params.length}`)
      }
      if (patch.name !== undefined) set('name', patch.name)
      if (patch.kind !== undefined) set('kind', patch.kind)
      if (patch.startsAt !== undefined) set('starts_at', patch.startsAt)
      if (patch.endsAt !== undefined) set('ends_at', patch.endsAt)
      if (patch.campaignId !== undefined) set('campaign_id', patch.campaignId)
      if (sets.length > 0) {
        await m.query(
          `UPDATE promotions SET ${sets.join(', ')} WHERE id = $1`,
          params
        )
      }

      if (!patch.targets) return
      if (kindChanged) {
        for (const t of patch.targets) {
          await this.insertTarget(
            m,
            id,
            t,
            t.id ? (consumed.get(t.id) ?? 0) : 0
          )
        }
        return
      }
      const keep = patch.targets.flatMap((t) => (t.id ? [t.id] : []))
      await m.query(
        `DELETE FROM promotion_targets
          WHERE promotion_id = $1 AND NOT (id = ANY($2::uuid[]))`,
        [id, keep]
      )
      for (const t of patch.targets) {
        if (t.id) {
          await m.query(
            `UPDATE promotion_targets
                SET product_model_id = $3, category_id = $4, value = $5, unit_limit = $6
              WHERE id = $2 AND promotion_id = $1`,
            [id, t.id, t.productModelId, t.categoryId, t.value, t.unitLimit]
          )
        } else {
          await this.insertTarget(m, id, t, 0)
        }
      }
    })
  }

  /**
   * Reconfere sob o lock da promoção (o caso de uso leu fora da transação):
   * começar, encerrar ou consumir entre a leitura e a gravação não pode deixar
   * trocar alvos, valores ou tipo, nem baixar um limite, nem apagar alvo que
   * já foi usado ou referenciado por pedido.
   */
  private async assertEditable(
    m: EntityManager,
    id: UUID,
    current: {
      kind: string
      starts_at: Date
      ends_at: Date
      ended_at: Date | null
    },
    patch: {
      name?: string
      kind?: PromotionKind
      startsAt?: Date
      endsAt?: Date
      campaignId?: UUID | null
      targets?: PromotionTargetWrite[]
    },
    now: Date
  ): Promise<void> {
    const structural =
      patch.kind !== undefined ||
      patch.startsAt !== undefined ||
      patch.targets !== undefined
    if (current.ended_at !== null) {
      if (
        structural ||
        patch.endsAt !== undefined ||
        patch.campaignId !== undefined
      ) {
        throw new BadRequestException(
          'Promoção encerrada: só o nome pode ser alterado.'
        )
      }
      return
    }
    const startsAt = patch.startsAt ?? new Date(current.starts_at)
    const endsAt = patch.endsAt ?? new Date(current.ends_at)
    if (!(endsAt.getTime() > startsAt.getTime())) {
      throw new BadRequestException(
        'A data de término deve ser depois da data de início.'
      )
    }
    const started = new Date(current.starts_at).getTime() <= now.getTime()
    const STARTED = 'A promoção já começou: '
    const targets = (await m.query(
      `SELECT t.id, t.product_model_id, t.category_id, t.value::text AS value,
              t.unit_limit, t.units_consumed,
              EXISTS (SELECT 1 FROM order_items oi WHERE oi.promotion_target_id = t.id) AS referenced
         FROM promotion_targets t WHERE t.promotion_id = $1 FOR UPDATE OF t`,
      [id]
    )) as {
      id: string
      product_model_id: string | null
      category_id: string | null
      value: string
      unit_limit: number | null
      units_consumed: number
      referenced: boolean
    }[]
    const byId = new Map(targets.map((t) => [t.id as string, t]))

    if (started) {
      if (
        patch.startsAt !== undefined &&
        patch.startsAt.getTime() !== new Date(current.starts_at).getTime()
      ) {
        throw new ConflictException(
          `${STARTED}a data de início não pode mudar.`
        )
      }
      if (patch.kind !== undefined && patch.kind !== current.kind) {
        throw new ConflictException(`${STARTED}o tipo não pode mudar.`)
      }
    }
    if (patch.targets === undefined) return

    const sentIds = patch.targets.flatMap((t) => (t.id ? [t.id as string] : []))
    if (sentIds.some((sid) => !byId.has(sid))) {
      throw new BadRequestException(
        'O alvo informado não pertence a esta promoção.'
      )
    }
    const sent = new Set(sentIds)
    const dropped = targets.filter((t) => !sent.has(t.id))
    const kindChanged = patch.kind !== undefined && patch.kind !== current.kind
    if (started) {
      if (
        patch.targets.length !== targets.length ||
        sent.size !== sentIds.length ||
        sentIds.length !== patch.targets.length
      ) {
        throw new ConflictException(
          `${STARTED}não é possível adicionar, remover nem trocar alvos.`
        )
      }
    } else if (
      dropped.some((t) => t.units_consumed > 0 || t.referenced) ||
      (kindChanged && targets.some((t) => t.referenced))
    ) {
      // Apagar alvo zeraria `order_items.promotion_target_id` (SET NULL) e
      // perderia o consumo. Trocar o tipo recria os alvos com o mesmo id e o
      // mesmo consumido, mas só se nenhum pedido aponta para eles.
      throw new ConflictException(
        'Há alvo com unidades consumidas ou pedidos: ele não pode ser removido nem recriado.'
      )
    }
    for (const w of patch.targets) {
      const old = w.id ? byId.get(w.id) : undefined
      if (!old) continue
      const sameScope =
        (w.productModelId ?? null) === old.product_model_id &&
        (w.categoryId ?? null) === old.category_id
      const sameValue = Number(w.value) === Number(old.value)
      if (started) {
        if (!sameScope) {
          throw new ConflictException(`${STARTED}o alvo não pode ser trocado.`)
        }
        if (!sameValue) {
          throw new ConflictException(`${STARTED}o valor não pode mudar.`)
        }
      }
      // Limite novo nunca fica abaixo do atual nem do consumido (nem ganha
      // limite onde não havia: sem limite só "sai", nunca "entra" depois).
      if (started && w.unitLimit !== null) {
        if (
          old.unit_limit === null ||
          w.unitLimit < old.unit_limit ||
          w.unitLimit < old.units_consumed
        ) {
          throw new ConflictException(
            'O limite de unidades só pode aumentar depois que a promoção começa.'
          )
        }
      }
    }
  }

  async end(id: UUID, now: Date): Promise<void> {
    await this.dataSource.query(
      `UPDATE promotions SET ended_at = $2 WHERE id = $1 AND ended_at IS NULL`,
      [id, now]
    )
  }

  async findById(id: UUID): Promise<PromotionView | null> {
    return (await this.load([id]))[0] ?? null
  }

  async findPage(
    filter: PromotionPageFilter,
    now: Date
  ): Promise<{ items: PromotionView[]; total: number }> {
    const params: unknown[] = [now]
    const where: string[] = []
    if (filter.q) {
      params.push(likeTerm(filter.q))
      where.push(`p.name ILIKE $${params.length}`)
    }
    if (filter.campaignId) {
      params.push(filter.campaignId)
      where.push(`p.campaign_id = $${params.length}`)
    }
    const base = `FROM promotions p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`
    const sub = `SELECT p.id, p.starts_at, p.created_at, ${STATUS_SQL} AS status ${base}`
    const statusClause = filter.status
      ? (params.push(filter.status), `WHERE s.status = $${params.length}`)
      : ''
    const total = (await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM (${sub}) s ${statusClause}`,
      params
    )) as { n: number }[]
    params.push(filter.limit, (filter.page - 1) * filter.limit)
    const ids = (await this.dataSource.query(
      `SELECT s.id FROM (${sub}) s ${statusClause}
        ORDER BY s.starts_at DESC, s.created_at DESC, s.id
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    )) as { id: UUID }[]
    return {
      items: await this.load(ids.map((r) => r.id)),
      total: total[0]?.n ?? 0
    }
  }

  async findExistingCategoryIds(ids: UUID[]): Promise<UUID[]> {
    if (ids.length === 0) return []
    const rows = (await this.dataSource.query(
      `SELECT id FROM categories WHERE id = ANY($1::uuid[])`,
      [ids]
    )) as { id: UUID }[]
    return rows.map((r) => r.id)
  }

  private async insertTarget(
    m: EntityManager,
    promotionId: UUID,
    t: PromotionTargetWrite,
    consumed: number
  ): Promise<void> {
    await m.query(
      `INSERT INTO promotion_targets
         (id, promotion_id, product_model_id, category_id, value, unit_limit, units_consumed)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        t.id ?? randomUUID(),
        promotionId,
        t.productModelId,
        t.categoryId,
        t.value,
        t.unitLimit,
        consumed
      ]
    )
  }

  /** Promoções pelos ids, na ordem recebida, com os alvos (e reservas) numa consulta só. */
  private async load(ids: UUID[]): Promise<PromotionView[]> {
    if (ids.length === 0) return []
    const promos = (await this.dataSource.query(
      `SELECT p.id, p.name, p.kind, p.starts_at, p.ends_at, p.ended_at, p.created_by, p.created_at,
              p.campaign_id, c.name AS campaign_name
         FROM promotions p LEFT JOIN campaigns c ON c.id = p.campaign_id
        WHERE p.id = ANY($1::uuid[])`,
      [ids]
    )) as RawPromotion[]
    const targets = (await this.dataSource.query(
      `SELECT t.id, t.promotion_id, t.product_model_id, pm.name AS model_name,
              ROUND(pm.suggested_price, 2)::text AS base_price,
              t.category_id, c.name AS category_name,
              t.value::text AS value, t.unit_limit, t.units_consumed,
              COALESCE((
                SELECT SUM(oi.quantity - oi.retired_quantity)
                  FROM order_items oi
                  JOIN orders o ON o.id = oi.order_id
                 WHERE oi.promotion_target_id = t.id
                   AND o.status IN ('NEW', 'CONTACTED')
              ), 0)::int AS reserved
         FROM promotion_targets t
         LEFT JOIN product_models pm ON pm.id = t.product_model_id
         LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.promotion_id = ANY($1::uuid[])
        ORDER BY pm.name NULLS LAST, c.name NULLS LAST, t.id`,
      [ids]
    )) as RawTarget[]
    const byPromotion = new Map<string, PromotionTargetView[]>()
    for (const t of targets) {
      const list = byPromotion.get(t.promotion_id) ?? []
      list.push({
        id: t.id as UUID,
        productModelId: t.product_model_id as UUID | null,
        productModelName: t.model_name,
        categoryId: t.category_id as UUID | null,
        categoryName: t.category_name,
        basePrice: t.base_price,
        value: t.value,
        unitLimit: t.unit_limit,
        unitsConsumed: t.units_consumed,
        reserved: t.reserved
      })
      byPromotion.set(t.promotion_id, list)
    }
    const byId = new Map(promos.map((p) => [p.id, p]))
    return ids.flatMap((id) => {
      const p = byId.get(id)
      if (!p) return []
      return [
        {
          id: p.id as UUID,
          name: p.name,
          kind: p.kind as PromotionKind,
          startsAt: new Date(p.starts_at),
          endsAt: new Date(p.ends_at),
          endedAt: p.ended_at ? new Date(p.ended_at) : null,
          createdBy: p.created_by as UUID,
          createdAt: new Date(p.created_at),
          campaignId: p.campaign_id as UUID | null,
          campaignName: p.campaign_name,
          targets: byPromotion.get(p.id) ?? []
        }
      ]
    })
  }
}
