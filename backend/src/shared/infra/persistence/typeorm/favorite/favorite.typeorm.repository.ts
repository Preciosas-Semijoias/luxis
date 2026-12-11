import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { UUID } from 'crypto'
import type { DataSource, EntityManager } from 'typeorm'

/** Máximo de favoritos por cliente e por visitante anônimo. */
export const MAX_FAVORITES = 100
/** Linhas anônimas sem atividade há mais que isto são apagadas. */
export const ANONYMOUS_RETENTION_MONTHS = 12

export type AddFavoriteResult = 'ok' | 'unknown' | 'limit'

/**
 * Peça que pode ser favoritada: já foi publicada alguma vez (qualquer status).
 * Rascunho/nunca publicada não existe para quem favorita (sem enumeração);
 * arquivada continua valendo para a lista não "esquecer" a peça. O instante
 * vai como parâmetro (`new Date()`), como no catálogo: o mesmo driver que grava
 * `published_at` o serializa, sem depender do relógio/fuso do Postgres.
 */
const favoritable = (nowParam: number) =>
  `pm.published_at IS NOT NULL AND pm.published_at <= $${nowParam}`

/**
 * Favoritos em SQL direto. As travas consultivas (por cliente / por visitante,
 * dentro da transação) tornam o teto de 100 seguro sob concorrência. Nenhum
 * método recebe nem grava IP.
 */
@Injectable()
export class FavoriteTypeOrmRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findCustomerId(cognitoSub: string): Promise<UUID | null> {
    const rows: { id: UUID }[] = await this.dataSource.query(
      `SELECT id FROM customers WHERE cognito_sub = $1 LIMIT 1`,
      [cognitoSub]
    )
    return rows[0]?.id ?? null
  }

  /** Mais recentes primeiro. */
  async list(customerId: UUID): Promise<string[]> {
    const rows: { slug: string }[] = await this.dataSource.query(
      `SELECT pm.slug
         FROM customer_favorites f
         JOIN product_models pm ON pm.id = f.product_model_id
        WHERE f.customer_id = $1
        ORDER BY f.created_at DESC, pm.slug ASC`,
      [customerId]
    )
    return rows.map((r) => r.slug)
  }

  async add(customerId: UUID, slug: string): Promise<AddFavoriteResult> {
    return this.dataSource.transaction(async (tx) => {
      await this.lock(tx, `cf:${customerId}`)
      // A anonimização zera o cognito_sub segurando esta mesma trava: quem esperou
      // por ela relê a conta e não grava em cliente já anonimizada.
      if (!(await this.hasAccount(tx, customerId))) return 'unknown'
      const id = await this.modelId(tx, slug)
      if (!id) return 'unknown'
      const exists = await tx.query(
        `SELECT 1 FROM customer_favorites WHERE customer_id = $1 AND product_model_id = $2`,
        [customerId, id]
      )
      if (exists.length > 0) return 'ok'
      if ((await this.countCustomer(tx, customerId)) >= MAX_FAVORITES) {
        return 'limit'
      }
      await tx.query(
        `INSERT INTO customer_favorites (customer_id, product_model_id) VALUES ($1, $2)`,
        [customerId, id]
      )
      return 'ok'
    })
  }

  async remove(customerId: UUID, slug: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM customer_favorites
        WHERE customer_id = $1
          AND product_model_id IN (SELECT id FROM product_models WHERE slug = $2)`,
      [customerId, slug]
    )
  }

  /**
   * Junta `slugs` (mais recentes primeiro) ao perfil sem passar de 100: o que já
   * estava salvo tem prioridade e a ordem da lista local decide quem entra.
   * Slug desconhecido é ignorado. Apaga as linhas anônimas de `visitorId` (as
   * peças vêm do corpo, nunca da tabela anônima: ninguém lê a lista de outro).
   */
  async merge(
    customerId: UUID,
    slugs: string[],
    visitorId?: string
  ): Promise<string[]> {
    await this.dataSource.transaction(async (tx) => {
      await this.lock(tx, `cf:${customerId}`)
      const hasAccount = await this.hasAccount(tx, customerId)
      // Mesma trava do `setAnonymous`: um PUT anônimo concorrente não insere
      // linha depois do DELETE (que ficaria contada em dobro). Ordem fixa
      // cf -> af; `setAnonymous` só pega af, sem ciclo.
      if (visitorId) await this.lock(tx, `af:${visitorId}`)
      // Conta anonimizada no meio da espera: nada entra (as linhas anônimas ainda saem).
      const unique = hasAccount ? [...new Set(slugs)] : []
      const rows: { id: UUID; slug: string }[] =
        unique.length === 0
          ? []
          : await tx.query(
              `SELECT pm.id, pm.slug FROM product_models pm
                WHERE pm.slug = ANY($1::text[]) AND ${favoritable(2)}`,
              [unique, new Date()]
            )
      const idBySlug = new Map(rows.map((r) => [r.slug, r.id]))
      const current: { product_model_id: UUID }[] = await tx.query(
        `SELECT product_model_id FROM customer_favorites WHERE customer_id = $1`,
        [customerId]
      )
      const have = new Set(current.map((r) => r.product_model_id))
      let room = MAX_FAVORITES - have.size
      const ids: UUID[] = []
      for (const slug of unique) {
        const id = idBySlug.get(slug)
        if (!id || have.has(id)) continue
        if (room <= 0) break
        ids.push(id)
        room -= 1
      }
      if (ids.length > 0) {
        // 1 ms de diferença por posição: preserva a ordem "mais recente primeiro".
        await tx.query(
          `INSERT INTO customer_favorites (customer_id, product_model_id, created_at)
           SELECT $1, t.id, now() - (t.ord * interval '1 millisecond')
             FROM unnest($2::uuid[]) WITH ORDINALITY AS t(id, ord)
           ON CONFLICT DO NOTHING`,
          [customerId, ids]
        )
      }
      if (visitorId) {
        await tx.query(
          `DELETE FROM anonymous_favorites WHERE visitor_id = $1`,
          [visitorId]
        )
      }
    })
    return this.list(customerId)
  }

  /**
   * Favorito/desfavorito de um aparelho anônimo. Slug que não pode ser
   * favoritado e teto de 100 não criam nada e não sinalizam erro (o chamador
   * responde sempre 204). Toda atividade renova `last_seen_at` do visitante.
   */
  async setAnonymous(
    visitorId: string,
    slug: string,
    active: boolean
  ): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      await this.lock(tx, `af:${visitorId}`)
      const id = await this.modelId(tx, slug)
      if (!active) {
        await tx.query(
          `DELETE FROM anonymous_favorites
            WHERE visitor_id = $1
              AND product_model_id IN (SELECT id FROM product_models WHERE slug = $2)`,
          [visitorId, slug]
        )
      } else if (id) {
        const exists = await tx.query(
          `SELECT 1 FROM anonymous_favorites WHERE visitor_id = $1 AND product_model_id = $2`,
          [visitorId, id]
        )
        if (exists.length === 0) {
          const [{ n }] = await tx.query(
            `SELECT COUNT(*)::int AS n FROM anonymous_favorites WHERE visitor_id = $1`,
            [visitorId]
          )
          if (n < MAX_FAVORITES) {
            await tx.query(
              `INSERT INTO anonymous_favorites (visitor_id, product_model_id) VALUES ($1, $2)`,
              [visitorId, id]
            )
          }
        }
      }
      await tx.query(
        `UPDATE anonymous_favorites SET last_seen_at = now() WHERE visitor_id = $1`,
        [visitorId]
      )
    })
  }

  async purgeStaleAnonymous(): Promise<number> {
    const rows: unknown[] = await this.dataSource.query(
      `DELETE FROM anonymous_favorites
        WHERE last_seen_at < now() - ($1::int * interval '1 month')
        RETURNING 1`,
      [ANONYMOUS_RETENTION_MONTHS]
    )
    return rows.length
  }

  // --- internos ---

  private async lock(tx: EntityManager, key: string): Promise<void> {
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [key])
  }

  /** Conta ainda ativa (cognito_sub presente); a anonimização o zera. */
  private async hasAccount(
    tx: EntityManager,
    customerId: UUID
  ): Promise<boolean> {
    const rows = await tx.query(
      `SELECT 1 FROM customers WHERE id = $1 AND cognito_sub IS NOT NULL`,
      [customerId]
    )
    return rows.length > 0
  }

  private async modelId(tx: EntityManager, slug: string): Promise<UUID | null> {
    const rows: { id: UUID }[] = await tx.query(
      `SELECT pm.id FROM product_models pm WHERE pm.slug = $1 AND ${favoritable(2)}`,
      [slug, new Date()]
    )
    return rows[0]?.id ?? null
  }

  private async countCustomer(
    tx: EntityManager,
    customerId: UUID
  ): Promise<number> {
    const [{ n }] = await tx.query(
      `SELECT COUNT(*)::int AS n FROM customer_favorites WHERE customer_id = $1`,
      [customerId]
    )
    return n
  }
}
