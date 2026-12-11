import { UUID } from 'crypto'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'

/** Ocorrência de qualidade; também é o sujeito CASL `QualityOccurrence`. */
export class QualityOccurrence {
  constructor(
    public readonly id: UUID,
    public readonly productId: UUID,
    public readonly reason: QualityReason,
    public readonly reasonNote: string | null,
    public readonly origin: QualityOrigin,
    public readonly status: OccurrenceStatus,
    public readonly outcome: QualityOutcome | null
  ) {}
}
