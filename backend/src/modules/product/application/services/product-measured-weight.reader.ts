import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { DataSource } from 'typeorm'

/**
 * Peso próprio da peça (g, só para staff). Consulta à parte, de propósito: o
 * Product de domínio não o carrega, então nenhuma rota que devolve Product cru
 * (revendedora, venda, romaneio, devolução...) consegue vazá-lo.
 */
@Injectable()
export class ProductMeasuredWeightReader {
  constructor(@Inject('DataSource') private readonly dataSource: DataSource) {}

  async byIds(ids: UUID[]): Promise<Map<string, string | null>> {
    if (ids.length === 0) return new Map()
    const rows: { id: string; measured_weight_g: string | null }[] =
      await this.dataSource.query(
        `SELECT id, measured_weight_g FROM products WHERE id = ANY($1::uuid[])`,
        [ids]
      )
    return new Map(rows.map((r) => [r.id, r.measured_weight_g]))
  }
}
