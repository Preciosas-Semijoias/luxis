import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { normalizeWhatsapp } from '@/modules/order/domain/services/order-whatsapp'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { CATALOG_CODE_PATTERN } from '@/modules/reseller-catalog/domain/catalog-code'
import {
  CatalogOwner,
  ResellerCatalogRepository
} from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'

@Injectable()
export class ResellerCatalogTypeOrmRepository
  implements ResellerCatalogRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findActiveOwner(code: string): Promise<CatalogOwner | null> {
    if (!CATALOG_CODE_PATTERN.test(code)) return null
    const rows: { id: UUID; name: string; phone: string }[] =
      await this.dataSource.query(
        `SELECT id, name, phone FROM users
          WHERE catalog_code = $1 AND role = $2 AND status = $3`,
        [code, Role.RESELLER, UserStatus.ACTIVE]
      )
    const owner = rows[0]
    if (!owner || !normalizeWhatsapp(owner.phone)) return null
    return {
      resellerId: owner.id,
      firstName: owner.name.trim().split(/\s+/)[0],
      phone: owner.phone
    }
  }

  async getCode(resellerId: UUID): Promise<string | null> {
    const rows: { catalog_code: string | null }[] = await this.dataSource.query(
      `SELECT catalog_code FROM users WHERE id = $1`,
      [resellerId]
    )
    return rows[0]?.catalog_code ?? null
  }

  async setCode(resellerId: UUID, code: string | null): Promise<void> {
    await this.dataSource.query(
      `UPDATE users SET catalog_code = $2 WHERE id = $1`,
      [resellerId, code]
    )
  }

  async findHeldModelIds(
    resellerId: UUID,
    modelIds: UUID[]
  ): Promise<Set<UUID>> {
    if (modelIds.length === 0) return new Set()
    const rows: { model_id: UUID }[] = await this.dataSource.query(
      `SELECT DISTINCT p.model_id
         FROM inventory_products ip
         JOIN products p ON p.id = ip.product_id
        WHERE ip.reseller_id = $1 AND p.status = $2
          AND p.model_id = ANY($3::uuid[])`,
      [resellerId, ProductStatus.ASSIGNED, modelIds]
    )
    return new Set(rows.map((r) => r.model_id))
  }
}
