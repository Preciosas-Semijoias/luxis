import type { UUID } from 'crypto'
import type { DataSource } from 'typeorm'
import type { ExportContributor } from '@/modules/customer/application/services/customer-profile.service'

/** Slugs dos favoritos da própria cliente na exportação LGPD (mais recentes primeiro). */
export const createFavoritesExportContributor = (
  dataSource: Pick<DataSource, 'query'>
): ExportContributor => ({
  key: 'favorites',
  async contribute(customerId: UUID): Promise<string[]> {
    const rows: { slug: string }[] = await dataSource.query(
      `SELECT pm.slug
         FROM customer_favorites f
         JOIN product_models pm ON pm.id = f.product_model_id
        WHERE f.customer_id = $1
        ORDER BY f.created_at DESC, pm.slug ASC`,
      [customerId]
    )
    return rows.map((r) => r.slug)
  }
})
