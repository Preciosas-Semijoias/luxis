import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { ResolveDispatchItemDto } from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'

const errorsOf = async (plain: Record<string, unknown>) =>
  (await validate(plainToInstance(ResolveDispatchItemDto, plain))).map(
    (e) => e.property
  )

describe('ResolveDispatchItemDto: limites compatíveis com numeric(10,2)', () => {
  it('aceita o maior valor que cabe na coluna', async () => {
    expect(
      await errorsOf({
        outcome: QualityOutcome.REBATHED,
        rebathCost: 99999999.99
      })
    ).toEqual([])
    expect(
      await errorsOf({
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 99999999.99
      })
    ).toEqual([])
  })
  it('recusa rebathCost acima do que a coluna comporta (antes virava 500 no INSERT)', async () => {
    expect(
      await errorsOf({
        outcome: QualityOutcome.REBATHED,
        rebathCost: 100000000
      })
    ).toEqual(['rebathCost'])
  })
  it('recusa refundAmount acima do que a coluna comporta', async () => {
    expect(
      await errorsOf({
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 1e12
      })
    ).toEqual(['refundAmount'])
  })
})
