import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { UUID } from 'crypto'
import type { DataSource } from 'typeorm'

export interface FavoriteCount {
  logged: number
  anonymous: number
}

interface Row {
  key: UUID
  n: number
}

/**
 * Contagem agregada para a administração: só números (logadas e aparelhos
 * anônimos), nunca nomes nem listas. Um `GROUP BY` por tabela, sem N+1.
 */
@Injectable()
export class FavoriteCountsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Todo id pedido aparece no mapa (zerado se ninguém favoritou). */
  async countByModelIds(ids: UUID[]): Promise<Map<UUID, FavoriteCount>> {
    const out = new Map<UUID, FavoriteCount>(
      ids.map((id) => [id, { logged: 0, anonymous: 0 }])
    )
    if (ids.length === 0) return out
    const [logged, anonymous] = await Promise.all([
      this.dataSource.query<Row[]>(
        `SELECT product_model_id AS key, COUNT(*)::int AS n
           FROM customer_favorites WHERE product_model_id = ANY($1::uuid[])
          GROUP BY product_model_id`,
        [ids]
      ),
      this.dataSource.query<Row[]>(
        `SELECT product_model_id AS key, COUNT(*)::int AS n
           FROM anonymous_favorites WHERE product_model_id = ANY($1::uuid[])
          GROUP BY product_model_id`,
        [ids]
      )
    ])
    for (const r of logged) {
      const c = out.get(r.key)
      if (c) c.logged = r.n
    }
    for (const r of anonymous) {
      const c = out.get(r.key)
      if (c) c.anonymous = r.n
    }
    return out
  }

  /** Soma dos favoritos dos modelos de cada categoria (só categorias com algum). */
  async countByCategory(): Promise<Map<UUID, FavoriteCount>> {
    const [logged, anonymous] = await Promise.all([
      this.dataSource.query<Row[]>(
        `SELECT pm.category_id AS key, COUNT(*)::int AS n
           FROM customer_favorites f JOIN product_models pm ON pm.id = f.product_model_id
          GROUP BY pm.category_id`
      ),
      this.dataSource.query<Row[]>(
        `SELECT pm.category_id AS key, COUNT(*)::int AS n
           FROM anonymous_favorites f JOIN product_models pm ON pm.id = f.product_model_id
          GROUP BY pm.category_id`
      )
    ])
    const out = new Map<UUID, FavoriteCount>()
    const slot = (id: UUID) => {
      let c = out.get(id)
      if (!c) {
        c = { logged: 0, anonymous: 0 }
        out.set(id, c)
      }
      return c
    }
    for (const r of logged) slot(r.key).logged = r.n
    for (const r of anonymous) slot(r.key).anonymous = r.n
    return out
  }
}
