/**
 * Seed de QUALIDADE (ocorrências e remessas ao fornecedor) para DESENVOLVIMENTO.
 *
 * Roda ao fim do `seed:dev`, depois do volume. Tudo passa pelos casos de uso
 * do módulo `quality` (abrir, cancelar, descartar, criar/montar/enviar/
 * conferir/encerrar remessa). Única exceção: as datas. Os casos de uso gravam
 * "agora" (`now()` do banco), então depois de cada remessa ajustamos
 * `created_at`/`sent_at`/`closed_at`/`returned_at` por SQL, para ter remessa
 * atrasada (mais de 30 dias) e histórico espalhado.
 *
 * O cenário é declarativo (`buildQualityPlan`) e coberto por teste sem banco;
 * `seedQuality` só o executa. As peças reservadas vêm do estoque central
 * (IN_STOCK) dos fornecedores curados 0 e 1; o fornecedor 2 fica sem
 * ocorrências de propósito. Sem relação com o catálogo: são no máximo 2 peças
 * por modelo e só de modelos com 6 ou mais em estoque, então nenhum modelo
 * publicado perde a disponibilidade.
 */
import { UUID } from 'crypto'
import { provisionStock } from '@/shared/infra/database/seeds/seed-stock'
import { DataSource } from 'typeorm'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.repository'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'

export interface PlannedOccurrence {
  reason: QualityReason
  /** Obrigatório (por convenção do seed) quando o motivo é OTHER. */
  reasonNote?: string
  origin: QualityOrigin
}

/** `null` = pendente (a peça fica no fornecedor sem desfecho). */
export type PlannedResolution =
  | { outcome: QualityOutcome.REBATHED; rebathCost?: number }
  | { outcome: QualityOutcome.EXCHANGED }
  /** `share` = fração do custo da peça devolvida (0 < share < 1 = parcial). */
  | { outcome: QualityOutcome.REFUNDED; share: number }
  | { outcome: QualityOutcome.UNRESOLVED_LOSS }
  | null

export type PlannedItem =
  | { occurrence: PlannedOccurrence; resolution: PlannedResolution }
  /** Reenvio: item pendente (índice `index`) de uma remessa CLOSED anterior. */
  | { carryFrom: string; index: number; resolution: null }

export interface PlannedDispatch {
  key: string
  /** Índice entre os fornecedores curados (`supplierIds`). */
  supplier: number
  /** OPEN = em montagem; SENT = enviada (itens conferidos ou não); CLOSED = encerrada. */
  status: 'OPEN' | 'SENT' | 'CLOSED'
  notes: string
  /** Só SENT/CLOSED: há quantos dias foi enviada. */
  sentDaysAgo?: number
  /** Só CLOSED: há quantos dias foi encerrada. */
  closedDaysAgo?: number
  items: PlannedItem[]
}

export interface PlannedLoose {
  supplier: number
  /** OPEN = reservada sem remessa; CANCELLED = cancelada; DISCARDED = perda direta. */
  kind: 'OPEN' | 'CANCELLED' | 'DISCARDED'
  occurrence: PlannedOccurrence
  openedDaysAgo: number
}

export interface QualityPlan {
  dispatches: PlannedDispatch[]
  loose: PlannedLoose[]
}

const occ = (
  reason: QualityReason,
  origin: QualityOrigin,
  reasonNote?: string
): PlannedOccurrence => ({ reason, origin, reasonNote })
const { DAMAGE, TARNISH, TONE_MISMATCH, OTHER } = QualityReason
const { ARRIVAL, LATER } = QualityOrigin

export function buildQualityPlan(): QualityPlan {
  return {
    dispatches: [
      {
        // Encerrada com 2 pendentes (rebanho parcial) e um de cada desfecho.
        key: 'A',
        supplier: 0,
        status: 'CLOSED',
        notes: 'Lote de agosto: remessa de rebanho e trocas',
        sentDaysAgo: 52,
        closedDaysAgo: 38,
        items: [
          {
            occurrence: occ(TARNISH, LATER),
            resolution: { outcome: QualityOutcome.REBATHED, rebathCost: 12 }
          },
          {
            occurrence: occ(TARNISH, ARRIVAL),
            resolution: { outcome: QualityOutcome.REBATHED }
          },
          {
            occurrence: occ(DAMAGE, ARRIVAL),
            resolution: { outcome: QualityOutcome.EXCHANGED }
          },
          {
            occurrence: occ(TONE_MISMATCH, ARRIVAL),
            resolution: { outcome: QualityOutcome.REFUNDED, share: 0.6 }
          },
          {
            occurrence: occ(OTHER, LATER, 'Fecho quebrou na primeira semana'),
            resolution: { outcome: QualityOutcome.UNRESOLVED_LOSS }
          },
          { occurrence: occ(TARNISH, LATER), resolution: null },
          { occurrence: occ(DAMAGE, LATER), resolution: null }
        ]
      },
      {
        // Atrasada: enviada há mais de 30 dias, quase tudo sem retorno.
        key: 'B',
        supplier: 1,
        status: 'SENT',
        notes: 'Escurecimento em colares',
        sentDaysAgo: 45,
        items: [
          {
            occurrence: occ(TARNISH, LATER),
            resolution: { outcome: QualityOutcome.REBATHED, rebathCost: 8 }
          },
          { occurrence: occ(TARNISH, LATER), resolution: null },
          { occurrence: occ(TARNISH, ARRIVAL), resolution: null },
          { occurrence: occ(DAMAGE, ARRIVAL), resolution: null }
        ]
      },
      {
        key: 'C',
        supplier: 1,
        status: 'SENT',
        notes: 'Tom diferente do mostruário',
        sentDaysAgo: 6,
        items: [
          { occurrence: occ(TONE_MISMATCH, ARRIVAL), resolution: null },
          { occurrence: occ(TONE_MISMATCH, ARRIVAL), resolution: null }
        ]
      },
      {
        // Reenvio de uma pendente da remessa A: os dias contam do envio original.
        key: 'D',
        supplier: 0,
        status: 'SENT',
        notes: 'Reenvio de pendentes da remessa A',
        sentDaysAgo: 9,
        items: [
          { carryFrom: 'A', index: 5, resolution: null },
          { occurrence: occ(DAMAGE, LATER), resolution: null }
        ]
      },
      {
        key: 'E',
        supplier: 0,
        status: 'OPEN',
        notes: 'Em montagem',
        items: [
          { occurrence: occ(DAMAGE, ARRIVAL), resolution: null },
          { occurrence: occ(TONE_MISMATCH, LATER), resolution: null }
        ]
      }
    ],
    loose: [
      {
        supplier: 0,
        kind: 'OPEN',
        occurrence: occ(DAMAGE, ARRIVAL),
        openedDaysAgo: 3
      },
      {
        supplier: 0,
        kind: 'OPEN',
        occurrence: occ(OTHER, LATER, 'Pedra solta, aguardando decisão'),
        openedDaysAgo: 11
      },
      {
        supplier: 1,
        kind: 'OPEN',
        occurrence: occ(TARNISH, LATER),
        openedDaysAgo: 1
      },
      {
        supplier: 0,
        kind: 'CANCELLED',
        occurrence: occ(OTHER, ARRIVAL, 'Registrada por engano'),
        openedDaysAgo: 14
      },
      {
        supplier: 1,
        kind: 'DISCARDED',
        occurrence: occ(DAMAGE, ARRIVAL),
        openedDaysAgo: 20
      }
    ]
  }
}

export interface QualityPlanSummary {
  occurrences: { OPEN: number; CLOSED: number; CANCELLED: number }
  outcomes: Record<QualityOutcome, number>
  dispatches: { OPEN: number; SENT: number; CLOSED: number }
  rebathWithCost: number
  partialRefund: number
  sentOverdue: number
  maxSentDaysAgo: number
  closedWithPending: number
  carried: number
  reasons: QualityReason[]
  origins: QualityOrigin[]
  otherWithoutNote: number
  suppliersUsed: number[]
}

/** Resumo do plano: usado nos testes para provar a cobertura sem banco. */
export function summarizeQualityPlan(plan: QualityPlan): QualityPlanSummary {
  const s: QualityPlanSummary = {
    occurrences: { OPEN: 0, CLOSED: 0, CANCELLED: 0 },
    outcomes: {
      [QualityOutcome.REBATHED]: 0,
      [QualityOutcome.EXCHANGED]: 0,
      [QualityOutcome.REFUNDED]: 0,
      [QualityOutcome.UNRESOLVED_LOSS]: 0
    },
    dispatches: { OPEN: 0, SENT: 0, CLOSED: 0 },
    rebathWithCost: 0,
    partialRefund: 0,
    sentOverdue: 0,
    maxSentDaysAgo: 0,
    closedWithPending: 0,
    carried: 0,
    reasons: [],
    origins: [],
    otherWithoutNote: 0,
    suppliersUsed: []
  }
  const used = new Set<number>()
  const seeOccurrence = (o: PlannedOccurrence) => {
    s.reasons.push(o.reason)
    s.origins.push(o.origin)
    if (o.reason === QualityReason.OTHER && !o.reasonNote) s.otherWithoutNote++
  }
  for (const d of plan.dispatches) {
    used.add(d.supplier)
    s.dispatches[d.status]++
    if (d.sentDaysAgo !== undefined) {
      s.maxSentDaysAgo = Math.max(s.maxSentDaysAgo, d.sentDaysAgo)
      if (d.status === 'SENT' && d.sentDaysAgo > 30) s.sentOverdue++
    }
    let pending = 0
    for (const item of d.items) {
      if ('carryFrom' in item) {
        s.carried++
        pending++
        continue
      }
      seeOccurrence(item.occurrence)
      const r = item.resolution
      if (r === null) {
        s.occurrences.OPEN++
        pending++
        continue
      }
      s.occurrences.CLOSED++
      s.outcomes[r.outcome]++
      if (r.outcome === QualityOutcome.REBATHED && (r.rebathCost ?? 0) > 0)
        s.rebathWithCost++
      if (r.outcome === QualityOutcome.REFUNDED && r.share > 0 && r.share < 1)
        s.partialRefund++
    }
    if (d.status === 'CLOSED' && pending > 0) s.closedWithPending++
  }
  for (const l of plan.loose) {
    used.add(l.supplier)
    seeOccurrence(l.occurrence)
    if (l.kind === 'OPEN') s.occurrences.OPEN++
    else if (l.kind === 'CANCELLED') s.occurrences.CANCELLED++
    else {
      s.occurrences.CLOSED++
      s.outcomes[QualityOutcome.UNRESOLVED_LOSS]++
    }
  }
  s.suppliersUsed = [...used].sort()
  return s
}

export interface QualityUseCases {
  openOccurrence: OpenQualityOccurrenceUseCase
  cancelOccurrence: CancelQualityOccurrenceUseCase
  discardOccurrence: DiscardQualityOccurrenceUseCase
  createDispatch: CreateSupplierDispatchUseCase
  addOccurrences: AddOccurrencesToDispatchUseCase
  sendDispatch: SendSupplierDispatchUseCase
  resolveItem: ResolveDispatchItemUseCase
  closeDispatch: CloseSupplierDispatchUseCase
}

/** Monta os casos de uso sobre um DataSource (testes; o seed:dev usa o Nest). */
export function buildQualityUseCases(ds: DataSource): QualityUseCases {
  const occRepo = new QualityOccurrenceTypeOrmRepository(
    ds.getRepository(QualityOccurrenceTypeOrmEntity)
  )
  const dispatchRepo = new SupplierDispatchTypeOrmRepository(
    ds.getRepository(SupplierDispatchTypeOrmEntity)
  )
  const reader = new SupplierDispatchReader(dispatchRepo, occRepo)
  return {
    openOccurrence: new OpenQualityOccurrenceUseCase(occRepo),
    cancelOccurrence: new CancelQualityOccurrenceUseCase(occRepo),
    discardOccurrence: new DiscardQualityOccurrenceUseCase(occRepo),
    createDispatch: new CreateSupplierDispatchUseCase(dispatchRepo, reader),
    addOccurrences: new AddOccurrencesToDispatchUseCase(dispatchRepo, reader),
    sendDispatch: new SendSupplierDispatchUseCase(dispatchRepo, reader),
    resolveItem: new ResolveDispatchItemUseCase(dispatchRepo, reader),
    closeDispatch: new CloseSupplierDispatchUseCase(dispatchRepo, reader)
  }
}

export interface QualitySeedContext extends QualityUseCases {
  ds: DataSource
  /** Quem "abriu" as ocorrências (a administradora do seed). */
  userId: UUID
  /** Fornecedores curados, na ordem de `SUPPLIERS` do main.seed. */
  supplierIds: UUID[]
  daysAgo: (n: number) => Date
}

export interface QualitySeedResult {
  occurrences: number
  dispatches: number
  pieces: number
  /** Preenchido quando o seed foi pulado (e por quê); nunca derruba o seed geral. */
  skipped?: string
}

/**
 * Peças IN_STOCK do fornecedor, sem esvaziar nenhum modelo (ver cabeçalho).
 * Pode devolver menos que `quantity` (volume pequeno): quem chama decide.
 */
async function pickPieces(
  ds: DataSource,
  supplierId: UUID,
  quantity: number
): Promise<{ id: UUID; unitCost: number }[]> {
  const rows: { id: UUID; unit_cost: string }[] = await ds.query(
    `SELECT x.id, x.unit_cost
       FROM (
         SELECT p.id, p.unit_cost, p.model_id,
                row_number() OVER (PARTITION BY p.model_id ORDER BY p.serial_number DESC) rn,
                count(*) OVER (PARTITION BY p.model_id) cnt
           FROM products p
           JOIN batches b ON b.id = p.batch_id
          WHERE b.supplier_id = $1
            AND p.status = 'IN_STOCK'
            AND NOT EXISTS (SELECT 1 FROM quality_occurrences q WHERE q.product_id = p.id)
       ) x
      WHERE x.cnt >= 6 AND x.rn <= 2
      ORDER BY x.rn, x.model_id, x.id
      LIMIT $2`,
    [supplierId, quantity]
  )
  return rows.map((r) => ({ id: r.id, unitCost: Number(r.unit_cost) }))
}

const skippedSeed = (reason: string): QualitySeedResult => ({
  occurrences: 0,
  dispatches: 0,
  pieces: 0,
  skipped: `seed de qualidade pulado: ${reason}`
})

/** Data de parede em UTC, como as colunas `timestamp` do módulo (ver utc-now.ts). */
const utcWall = (d: Date): string => d.toISOString().replace('Z', '')

const money = (value: number) => Math.round(value * 100) / 100

export async function seedQuality(
  ctx: QualitySeedContext
): Promise<QualitySeedResult> {
  const plan = buildQualityPlan()
  const { ds } = ctx
  const ago = (n: number): string => utcWall(ctx.daysAgo(n))

  // Idempotência: o seed de qualidade monta um cenário fechado. Se já existe
  // ocorrência (segunda execução sem dev:reset), não empilha outro cenário.
  const [{ n: existing }] = await ds.query(
    `SELECT count(*)::int AS n FROM quality_occurrences`
  )
  if (Number(existing) > 0) {
    return skippedSeed(
      'já existem ocorrências de qualidade; nada foi criado (use dev:reset para recomeçar).'
    )
  }

  // Reserva as peças de cada fornecedor de uma vez, na ordem em que o plano as usa.
  const needed = new Map<number, number>()
  const bump = (supplier: number) =>
    needed.set(supplier, (needed.get(supplier) ?? 0) + 1)
  for (const d of plan.dispatches)
    for (const item of d.items) if (!('carryFrom' in item)) bump(d.supplier)
  for (const l of plan.loose) bump(l.supplier)
  const pools = new Map<number, { id: UUID; unitCost: number }[]>()
  for (const [supplier, quantity] of needed) {
    const supplierId = ctx.supplierIds[supplier]
    if (!supplierId) {
      return skippedSeed(
        `faltam fornecedores curados (precisa do índice ${supplier}); rode o seed completo.`
      )
    }
    let picked = await pickPieces(ds, supplierId, quantity)
    if (picked.length < quantity) {
      // Sem volume (ex.: SEED_SCALE=small): cria o mínimo, em vez de pular.
      // Cada modelo próprio com 6 peças rende 2 elegíveis (ver `pickPieces`).
      const missing = quantity - picked.length
      for (let m = 0; m < Math.ceil(missing / 2); m++)
        await provisionStock(ds, supplierId, 'qualidade', 6)
      picked = await pickPieces(ds, supplierId, quantity)
    }
    if (picked.length < quantity) {
      return skippedSeed(
        `o fornecedor ${supplierId} tem só ${picked.length} peças elegíveis em estoque (precisa de ${quantity}, em modelos com 6 ou mais peças, mesmo depois de criar estoque próprio).`
      )
    }
    pools.set(supplier, picked)
  }
  const take = (supplier: number) => {
    const piece = pools.get(supplier)?.shift()
    if (!piece) throw new Error('seed de qualidade: peças esgotadas')
    return piece
  }

  const open = (piece: { id: UUID }, o: PlannedOccurrence) =>
    ctx.openOccurrence.execute(
      {
        productId: piece.id,
        reason: o.reason,
        reasonNote: o.reasonNote,
        origin: o.origin
      },
      ctx.userId
    )

  let occurrences = 0
  let pieces = 0
  /** Por remessa: ids das ocorrências na ordem dos itens, e dos itens (dispatch_items). */
  const occurrenceIds = new Map<string, UUID[]>()
  const itemIds = new Map<string, UUID[]>()

  for (const d of plan.dispatches) {
    const supplierId = ctx.supplierIds[d.supplier]
    const dispatch = await ctx.createDispatch.execute(
      { supplierId, notes: d.notes },
      ctx.userId
    )
    const occIds: UUID[] = []
    const ownIds: UUID[] = []
    const unitCosts: number[] = []
    for (const item of d.items) {
      if ('carryFrom' in item) {
        occIds.push(occurrenceIds.get(item.carryFrom)![item.index])
        unitCosts.push(0)
        continue
      }
      const piece = take(d.supplier)
      const created = await open(piece, item.occurrence)
      occIds.push(created.id)
      ownIds.push(created.id)
      unitCosts.push(piece.unitCost)
      occurrences++
      pieces++
    }
    occurrenceIds.set(d.key, occIds)
    const detail = await ctx.addOccurrences.execute(dispatch.id, {
      occurrenceIds: occIds
    })
    const byOccurrence = new Map(
      detail.items.map((i) => [i.occurrence.id, i.id])
    )
    itemIds.set(
      d.key,
      occIds.map((id) => byOccurrence.get(id)!)
    )
    if (d.status === 'OPEN') {
      await ds.query(
        `UPDATE supplier_dispatches SET created_at = $1 WHERE id = $2`,
        [ago(2), dispatch.id]
      )
      continue
    }
    await ctx.sendDispatch.execute(dispatch.id)
    for (const [i, item] of d.items.entries()) {
      const r = item.resolution
      if (!r) continue
      await ctx.resolveItem.execute(itemIds.get(d.key)![i], {
        outcome: r.outcome,
        rebathCost:
          r.outcome === QualityOutcome.REBATHED ? r.rebathCost : undefined,
        refundAmount:
          r.outcome === QualityOutcome.REFUNDED
            ? money(unitCosts[i] * r.share)
            : undefined
      })
    }
    if (d.status === 'CLOSED') await ctx.closeDispatch.execute(dispatch.id)

    // Datas: o caso de uso gravou "agora".
    const sent = ago(d.sentDaysAgo ?? 0)
    const closed = d.closedDaysAgo !== undefined ? ago(d.closedDaysAgo) : null
    const returned = closed ?? ago(Math.max(1, (d.sentDaysAgo ?? 1) - 4))
    await ds.query(
      `UPDATE supplier_dispatches SET created_at = $1, sent_at = $2, closed_at = $3 WHERE id = $4`,
      [ago((d.sentDaysAgo ?? 0) + 1), sent, closed, dispatch.id]
    )
    await ds.query(
      `UPDATE supplier_dispatch_items SET sent_at = $1 WHERE dispatch_id = $2`,
      [sent, dispatch.id]
    )
    await ds.query(
      `UPDATE supplier_dispatch_items SET returned_at = $1 WHERE dispatch_id = $2 AND returned_at IS NOT NULL`,
      [returned, dispatch.id]
    )
    if (ownIds.length > 0) {
      await ds.query(
        `UPDATE quality_occurrences
            SET opened_at = $1,
                closed_at = CASE WHEN status = 'CLOSED' THEN $2::timestamp ELSE NULL END
          WHERE id = ANY($3)`,
        [ago((d.sentDaysAgo ?? 0) + 3), returned, ownIds]
      )
    }
  }

  for (const l of plan.loose) {
    const piece = take(l.supplier)
    const created = await open(piece, l.occurrence)
    occurrences++
    pieces++
    if (l.kind === 'CANCELLED') await ctx.cancelOccurrence.execute(created.id)
    if (l.kind === 'DISCARDED') await ctx.discardOccurrence.execute(created.id)
    await ds.query(
      `UPDATE quality_occurrences
          SET opened_at = $1,
              closed_at = CASE WHEN status = 'OPEN' THEN NULL ELSE $2::timestamp END
        WHERE id = $3`,
      [ago(l.openedDaysAgo), ago(Math.max(0, l.openedDaysAgo - 1)), created.id]
    )
  }

  return { occurrences, dispatches: plan.dispatches.length, pieces }
}
