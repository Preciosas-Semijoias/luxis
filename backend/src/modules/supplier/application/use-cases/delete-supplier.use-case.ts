import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { SupplierRepository } from '@/modules/supplier/domain/repositories/supplier.repository'
import { DataSource } from 'typeorm'
import { UUID } from 'crypto'
import { isForeignKeyViolation } from '@/shared/common/utils/pg-errors'

@Injectable()
export class DeleteSupplierUseCase {
  constructor(
    @Inject('SupplierRepository')
    private readonly supplierRepository: SupplierRepository,
    @Inject('DataSource') private readonly dataSource: DataSource
  ) {}

  async execute(id: UUID): Promise<void> {
    const supplier = await this.supplierRepository.findById(id)
    if (!supplier) {
      throw new NotFoundException('Supplier not found')
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        // Trava a linha do fornecedor: abrir ocorrência / criar remessa em paralelo
        // seguram FOR SHARE nela, então a checagem abaixo vê o que eles confirmaram.
        const locked: unknown[] = await manager.query(
          `SELECT 1 FROM suppliers WHERE id = $1 FOR UPDATE`,
          [id]
        )
        if (locked.length === 0) {
          throw new NotFoundException('Supplier not found')
        }
        // Histórico de qualidade (parte 2): remessas e ocorrências de peças dos lotes
        // dele impedem a exclusão (as FKs são RESTRICT; aqui vira 409 claro).
        const dispatches: unknown[] = await manager.query(
          `SELECT 1 FROM supplier_dispatches WHERE supplier_id = $1 LIMIT 1`,
          [id]
        )
        if (dispatches.length > 0) {
          throw new ConflictException(
            'Este fornecedor tem remessa de qualidade registrada; não pode ser excluído.'
          )
        }
        const occurrences: unknown[] = await manager.query(
          `SELECT 1
           FROM quality_occurrences o
           JOIN products p ON p.id = o.product_id
           JOIN batches b ON b.id = p.batch_id
          WHERE b.supplier_id = $1
          LIMIT 1`,
          [id]
        )
        if (occurrences.length > 0) {
          throw new ConflictException(
            'Este fornecedor tem peça com ocorrência de qualidade registrada; não pode ser excluído.'
          )
        }
        // Combinado (parte 2b) e conferência de lote também são histórico (FKs RESTRICT).
        const specs: unknown[] = await manager.query(
          `SELECT 1 FROM model_supplier_specs WHERE supplier_id = $1 LIMIT 1`,
          [id]
        )
        if (specs.length > 0) {
          throw new ConflictException(
            'Este fornecedor tem combinado de especificações cadastrado; remova o combinado antes de excluí-lo.'
          )
        }
        const conferences: unknown[] = await manager.query(
          `SELECT 1 FROM batch_item_specs WHERE supplier_id = $1 LIMIT 1`,
          [id]
        )
        if (conferences.length > 0) {
          throw new ConflictException(
            'Este fornecedor tem lote com especificações registradas (combinado copiado ou conferência); não pode ser excluído.'
          )
        }
        await manager.query(`DELETE FROM suppliers WHERE id = $1`, [id])
      })
    } catch (error) {
      // Histórico novo entre as checagens e o DELETE: a FK recusa; 409 claro, não 500.
      if (isForeignKeyViolation(error)) {
        throw new ConflictException(
          'Este fornecedor ganhou histórico enquanto era excluído; não pode ser apagado.'
        )
      }
      throw error
    }
  }
}
