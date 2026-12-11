import { NotFoundException } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { SupplierDispatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.repository'

/** Guardas de linha ausente em resolveItem (a FK impede no banco; aqui prova a resposta). */
describe('resolveItem: linha ausente vira 404, nunca TypeError', () => {
  const itemId = randomUUID() as UUID
  const dispatchId = randomUUID() as UUID
  const occurrenceId = randomUUID() as UUID

  const repoWith = (missing: 'occurrence' | 'item') => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM supplier_dispatch_items WHERE id = $1 FOR UPDATE'))
        return missing === 'item' ? [] : []
      if (sql.includes('FROM supplier_dispatch_items WHERE id = $1'))
        return [
          {
            id: itemId,
            dispatch_id: dispatchId,
            occurrence_id: occurrenceId,
            sent_at: new Date(),
            returned_at: null
          }
        ]
      if (sql.includes('FROM supplier_dispatches WHERE id = $1 FOR UPDATE'))
        return [{ id: dispatchId, status: 'SENT', supplier_id: randomUUID() }]
      if (sql.includes('FROM quality_occurrences WHERE id = $1 FOR UPDATE'))
        return missing === 'occurrence'
          ? []
          : [{ id: occurrenceId, status: 'OPEN', product_id: randomUUID() }]
      throw new Error(`consulta inesperada: ${sql}`)
    })
    const manager = {
      query,
      transaction: async (cb: (m: unknown) => unknown) => cb({ query })
    }
    return new SupplierDispatchTypeOrmRepository({ manager } as never)
  }
  const resolution = {
    outcome: QualityOutcome.REBATHED,
    rebathCost: 0,
    refundAmount: null
  }

  it('ocorrência do item sumiu: 404 claro', async () => {
    await expect(
      repoWith('occurrence').resolveItem(itemId, resolution)
    ).rejects.toThrow(
      new NotFoundException('Ocorrência do item não encontrada')
    )
  })

  it('linha do item sumiu depois da leitura: 404 claro', async () => {
    await expect(
      repoWith('item').resolveItem(itemId, resolution)
    ).rejects.toThrow(new NotFoundException('Item da remessa não encontrado'))
  })
})
