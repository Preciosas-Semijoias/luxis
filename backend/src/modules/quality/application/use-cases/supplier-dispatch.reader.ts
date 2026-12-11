import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  SupplierDispatchDetailDto,
  SupplierDispatchDto,
  SupplierDispatchItemDto,
  SupplierDispatchQueryDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { toOccurrenceDto } from '@/modules/quality/application/use-cases/quality-occurrence.mapper'
import { QualityOccurrenceRepository } from '@/modules/quality/domain/repositories/quality-occurrence.repository'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

/** Monta os DTOs de remessa (e itens com a ocorrência) depois dos comandos. */
@Injectable()
export class SupplierDispatchReader {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly dispatches: SupplierDispatchRepository,
    @Inject('QualityOccurrenceRepository')
    private readonly occurrences: QualityOccurrenceRepository
  ) {}

  async list(query: SupplierDispatchQueryDto): Promise<SupplierDispatchDto[]> {
    return await this.dispatches.list({
      supplierId: query.supplierId,
      status: query.status
    })
  }

  async summary(id: UUID): Promise<SupplierDispatchDto> {
    const [row] = await this.dispatches.list({ id })
    if (!row) throw new NotFoundException('Remessa não encontrada')
    return row
  }

  async detail(id: UUID): Promise<SupplierDispatchDetailDto> {
    const summary = await this.summary(id)
    const items = await this.dispatches.listItems(id)
    const rows = await this.occurrences.list({
      ids: items.map((i) => i.occurrenceId)
    })
    const byId = new Map(rows.map((r) => [r.id, r]))
    const dtos: SupplierDispatchItemDto[] = items.flatMap((i) => {
      const row = byId.get(i.occurrenceId)
      return row
        ? [
            {
              id: i.id,
              occurrence: toOccurrenceDto(row),
              sentAt: i.sentAt,
              returnedAt: i.returnedAt
            }
          ]
        : []
    })
    return { ...summary, items: dtos }
  }

  /** Item conferido, com a ocorrência já fechada. */
  async item(itemId: UUID): Promise<SupplierDispatchItemDto> {
    const item = await this.dispatches.findItem(itemId)
    if (!item) throw new NotFoundException('Item da remessa não encontrado')
    const [row] = await this.occurrences.list({ id: item.occurrenceId })
    return {
      id: item.id,
      occurrence: toOccurrenceDto(row),
      sentAt: item.sentAt,
      returnedAt: item.returnedAt
    }
  }
}
