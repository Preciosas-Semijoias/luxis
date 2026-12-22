import { Injectable, Inject } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { CreateBatchDto } from '@/modules/batch/application/dtos/create-batch.dto'
import { Batch } from '@/modules/batch/domain/entities/batch.entity'
import { BatchFactory } from '@/modules/batch/domain/services/batch.factory'
import { ResolvedProductEntry } from '@/modules/batch/application/models/resolved-product-entry.model'
import {
  nextBatchCode,
  nextTagNumber
} from '@/shared/infra/persistence/typeorm/product/serial-sequence'
import * as crypto from 'crypto'
import { IProductEntryResolver } from '@/modules/batch/domain/services/product-entry-resolver.interface'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { BatchMapper } from '@/shared/infra/persistence/typeorm/batch/mappers/batch.mapper'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductMapper } from '@/shared/infra/persistence/typeorm/product/mappers/product.mapper'

@Injectable()
export class CreateBatchUseCase {
  constructor(
    @Inject('DataSource')
    private readonly dataSource: DataSource,

    @Inject('ProductEntryResolver')
    private readonly productEntryResolver: IProductEntryResolver
  ) {}

  async execute(input: CreateBatchDto): Promise<Batch> {
    // Um por vez: dois modelos novos do lote não podem disputar a mesma sigla.
    const entries: ResolvedProductEntry[] = []
    for (const entry of input.entries) {
      entries.push(await this.productEntryResolver.resolve(entry))
    }

    // Lote e peças são gravados juntos: ou entra tudo ou nada.
    return await this.dataSource.transaction(async (manager) => {
      const batchCode = await nextBatchCode(manager, input.arrivalDate)
      const nextNumbers = new Map<string, number>()
      // Ordem fixa das travas: lotes simultâneos não se bloqueiam em círculo.
      for (const entry of [...entries].sort((a, b) =>
        a.codes.localeCompare(b.codes)
      )) {
        if (nextNumbers.has(entry.codes)) continue
        nextNumbers.set(
          entry.codes,
          await nextTagNumber(manager, entry.categoryCode, entry.modelCode)
        )
      }

      const { batch, products } = BatchFactory.create(
        crypto.randomUUID(),
        input.arrivalDate,
        input.supplierId,
        entries,
        batchCode,
        nextNumbers
      )
      await manager.save(BatchTypeOrmEntity, BatchMapper.toTypeOrm(batch))
      await manager.save(
        ProductTypeOrmEntity,
        products.map((product) => ProductMapper.toTypeOrm(product))
      )
      return batch
    })
  }
}
