import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { DataSource } from 'typeorm'
import { UUID } from 'crypto'
import { isForeignKeyViolation } from '@/shared/common/utils/pg-errors'

@Injectable()
export class DeleteProductUseCase {
  constructor(
    @Inject('ProductRepository')
    private readonly productRepo: ProductRepository,
    @Inject('DataSource') private readonly dataSource: DataSource
  ) {}

  async execute(id: UUID): Promise<void> {
    const product = await this.productRepo.findById(id)
    if (!product) {
      throw new NotFoundException('Peça não encontrada.')
    }
    if (product.status !== ProductStatus.IN_STOCK) {
      throw new ConflictException(
        `A peça ${tagOf(product.serialNumber.getValue())} não está no estoque central e não pode ser excluída.`
      )
    }
    // Trava a peça e refaz as checagens dentro da transação: uma ocorrência
    // aberta (ou uma troca de estado) entre a leitura acima e o delete não passa.
    try {
      await this.dataSource.transaction(async (manager) => {
        const locked: { status: ProductStatus; serial_number: string }[] =
          await manager.query(
            `SELECT status, serial_number FROM products WHERE id = $1 FOR UPDATE`,
            [id]
          )
        if (locked.length === 0) {
          throw new NotFoundException('Peça não encontrada.')
        }
        if (locked[0].status !== ProductStatus.IN_STOCK) {
          throw new ConflictException(
            `A peça ${tagOf(locked[0].serial_number)} não está no estoque central e não pode ser excluída.`
          )
        }
        const history: unknown[] = await manager.query(
          `SELECT 1 FROM quality_occurrences WHERE product_id = $1 LIMIT 1`,
          [id]
        )
        if (history.length > 0) {
          throw new ConflictException(
            'Esta peça tem ocorrência de qualidade registrada; não pode ser excluída.'
          )
        }
        await manager.query(`DELETE FROM products WHERE id = $1`, [id])
      })
    } catch (error) {
      // Histórico novo entre as checagens e o DELETE: a FK recusa; 409 claro, não 500.
      if (isForeignKeyViolation(error)) {
        throw new ConflictException(
          'Esta peça ganhou histórico enquanto era excluída; não pode ser apagada.'
        )
      }
      throw error
    }
  }
}
