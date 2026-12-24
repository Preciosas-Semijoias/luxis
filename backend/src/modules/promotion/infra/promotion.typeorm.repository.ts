import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { UUID } from 'crypto'
import type { DataSource, EntityManager } from 'typeorm'
import type {
  PromotionCandidate,
  PromotionKind
} from '@/modules/promotion/domain/promotion.types'
import type {
  PromotionRepository,
  ReservationExclusion,
  TargetUsage
} from '@/modules/promotion/domain/repositories/promotion.repository'
import { reservedUnitsSql } from '@/modules/promotion/infra/reserved-units.sql'
import {
  consumeUsage,
  releaseUsage,
  type UsageSpec
} from '@/shared/infra/persistence/typeorm/usage-limit'

const SPEC: UsageSpec = {
  table: 'promotion_targets',
  counter: 'units_consumed',
  limit: 'unit_limit'
}

interface Raw {
  promotion_id: string
  target_id: string
  kind: string
  value: string
  starts_at: Date
  ends_at: Date
  created_at: Date
  product_model_id: string | null
  category_id: string | null
  unit_limit: number | null
  units_consumed: number
  reserved: number
}

@Injectable()
export class PromotionTypeOrmRepository implements PromotionRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findCandidates(
    modelIds: UUID[],
    categoryIds: UUID[],
    now: Date,
    exclude?: ReservationExclusion
  ): Promise<PromotionCandidate[]> {
    // Uma consulta só; "reserved" é agregado por alvo (sem N+1).
    const rows = (await this.dataSource.query(
      `SELECT p.id AS promotion_id, t.id AS target_id, p.kind, t.value::text AS value,
              p.starts_at, p.ends_at, p.created_at,
              t.product_model_id, t.category_id, t.unit_limit, t.units_consumed,
              ${reservedUnitsSql(
                '$3',
                `AND NOT ($4::uuid IS NOT NULL AND o.customer_id = $4::uuid
                          AND o.created_at >= $5
                          AND CASE WHEN $6::uuid IS NULL
                                   THEN o.assigned_by <> 'CATALOG_LINK'
                                   ELSE o.assigned_by = 'CATALOG_LINK'
                                        AND o.reseller_id IS NOT DISTINCT FROM $6::uuid
                              END)`
              )} AS reserved
         FROM promotion_targets t
         JOIN promotions p ON p.id = t.promotion_id
        WHERE p.ended_at IS NULL
          AND p.starts_at <= $3
          AND p.ends_at > $3
          AND (
            t.product_model_id = ANY($1::uuid[])
            OR t.category_id = ANY($2::uuid[])
            OR (t.product_model_id IS NULL AND t.category_id IS NULL)
          )`,
      [
        modelIds,
        categoryIds,
        now,
        exclude?.customerId ?? null,
        exclude?.since ?? null,
        exclude?.catalogResellerId ?? null
      ]
    )) as Raw[]
    return rows.map((r) => ({
      promotionId: r.promotion_id as UUID,
      targetId: r.target_id as UUID,
      kind: r.kind as PromotionKind,
      value: r.value,
      startsAt: new Date(r.starts_at),
      endsAt: new Date(r.ends_at),
      createdAt: new Date(r.created_at),
      productModelId: r.product_model_id as UUID | null,
      categoryId: r.category_id as UUID | null,
      unitLimit: r.unit_limit,
      unitsConsumed: r.units_consumed,
      reserved: r.reserved
    }))
  }

  async findTargetUsage(targetIds: UUID[]): Promise<TargetUsage[]> {
    if (targetIds.length === 0) return []
    const rows = (await this.dataSource.query(
      `SELECT t.id AS target_id, t.unit_limit, t.units_consumed
         FROM promotion_targets t
        WHERE t.id = ANY($1::uuid[])`,
      [targetIds]
    )) as {
      target_id: string
      unit_limit: number | null
      units_consumed: number
    }[]
    return rows.map((r) => ({
      targetId: r.target_id as UUID,
      unitLimit: r.unit_limit,
      unitsConsumed: r.units_consumed
    }))
  }

  consume(
    manager: EntityManager | undefined,
    targetId: UUID,
    units: number
  ): Promise<boolean> {
    return consumeUsage(
      manager ?? this.dataSource.manager,
      SPEC,
      targetId,
      units
    )
  }

  release(
    manager: EntityManager | undefined,
    targetId: UUID,
    units: number
  ): Promise<void> {
    return releaseUsage(
      manager ?? this.dataSource.manager,
      SPEC,
      targetId,
      units
    )
  }
}
