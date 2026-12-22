import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import { ConflictException } from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'

/**
 * Quando a peça aceita edição de custo/preço (409 quando não):
 * - SOLD: nada muda, a venda já foi feita;
 * - LOST (perda, troca ou reembolso do fornecedor): o custo de compra entra no
 *   custo do fornecedor da ocorrência, então `unit_cost` fica congelado
 *   (reenviar o mesmo valor, como o formulário faz, é aceito; o preço de venda
 *   de uma peça perdida não tem efeito financeiro e pode mudar).
 */
export function assertProductEditable(
  product: { status: ProductStatus; serial: string; unitCost: string },
  newUnitCost?: string
): void {
  if (product.status === ProductStatus.SOLD) {
    throw new ConflictException(
      `A peça ${tagOf(product.serial)} já foi vendida e não pode ser alterada.`
    )
  }
  if (
    product.status === ProductStatus.LOST &&
    newUnitCost !== undefined &&
    Number(newUnitCost) !== Number(product.unitCost)
  ) {
    throw new ConflictException(
      `A peça ${tagOf(product.serial)} está perdida (perda, troca ou reembolso do fornecedor): o custo dela não pode mais ser alterado.`
    )
  }
}
