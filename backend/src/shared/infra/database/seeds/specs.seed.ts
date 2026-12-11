/**
 * Seed de ESPECIFICAÇÕES (combinado e conferência da chegada, parte 2b) para
 * DESENVOLVIMENTO.
 *
 * Roda ao fim do `seed:dev`, depois do seed de qualidade. Tudo passa pelos
 * casos de uso do módulo `specs` (combinado por fornecedor, conferência do
 * item do lote, peso por peça, ocorrência fora do combinado). Única exceção:
 * a data da conferência (`conferred_at`), que o caso de uso grava como "agora".
 *
 * O cenário é declarativo (`buildSpecsPlan`) e coberto por teste sem banco.
 * Cobre itens dentro, fora (um por motivo: peso, banho, metal) e sem
 * conferência; o mesmo modelo com dois fornecedores de combinado diferente;
 * peças com peso próprio; e uma ocorrência `OUT_OF_SPEC` aberta pelo caso de
 * uso. Os modelos escolhidos nunca são os da amostra do catálogo, então o
 * catálogo gerado fica sem dado de especificação e sem peça de estado novo
 * nos modelos publicados.
 */
import { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { OpenOutOfSpecOccurrencesUseCase } from '@/modules/specs/application/use-cases/open-out-of-spec-occurrences.use-case'
import { GetBatchItemSpecsUseCase } from '@/modules/specs/application/use-cases/get-batch-item-specs.use-case'
import { SetProductMeasuredWeightUseCase } from '@/modules/specs/application/use-cases/set-product-measured-weight.use-case'
import { UpsertBatchItemSpecUseCase } from '@/modules/specs/application/use-cases/upsert-batch-item-spec.use-case'
import { UpsertModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/upsert-model-supplier-spec.use-case'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { ItemSpecStatus } from '@/modules/specs/domain/services/evaluate-item-spec'
import { provisionStock } from '@/shared/infra/database/seeds/seed-stock'
import { buildCatalogSample } from '@/shared/infra/database/seeds/catalog.seed'
import { BatchItemSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/batch-item-spec.typeorm.repository'
import { ItemPiecesTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-pieces.typeorm-query.repository'
import { ModelSupplierSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/model-supplier-spec.typeorm.repository'

export type OutReason = 'weight' | 'plating' | 'metal'

export interface PlannedSpecItem {
  key: string
  /** Índice entre os fornecedores curados (`supplierIds`). */
  supplier: number
  /** `shared` = o modelo comum aos fornecedores 0 e 1; `own` = o n-ésimo modelo só deste fornecedor; `dedicated` = modelo próprio do item. */
  model:
    | { shared: true }
    | { own: number }
    /** Modelo e lote criados só para este item, com `pieces` peças (ocorrência pequena e plausível). */
    | { dedicated: true; pieces: number }
  /** O que foi combinado com o fornecedor para o modelo. */
  agreed: {
    weightG?: number
    platingMilesimos?: number
    baseMetal?: BaseMetal
    tolerancePct?: number
  }
  /** O que veio na chegada do lote; ausente = sem conferência. */
  arrival?: {
    measuredAvgWeightG?: number
    declaredPlatingMilesimos?: number
    declaredBaseMetal?: BaseMetal
    reportRef?: string
  }
  /** Pesagens de peças individuais (as primeiras `count` peças do item). */
  pieceWeights?: { count: number; weightG: number }
  /** Abre `OUT_OF_SPEC` pelo caso de uso (só em item fora do combinado). */
  openOutOfSpec?: boolean
  /** Resultado esperado: o teste confere contra a avaliação de domínio. */
  expect: { status: ItemSpecStatus; out?: OutReason }
  /** Há quantos dias o lote foi conferido. */
  conferredDaysAgo?: number
}

export interface SpecsPlan {
  items: PlannedSpecItem[]
}

export function buildSpecsPlan(): SpecsPlan {
  return {
    items: [
      {
        // Dentro; uma peça pesada à parte (3,7 g) puxa a média para baixo sem reprovar.
        key: 'within',
        supplier: 0,
        model: { own: 0 },
        agreed: { weightG: 4, platingMilesimos: 3, baseMetal: BaseMetal.BRASS },
        arrival: {
          measuredAvgWeightG: 3.9,
          declaredPlatingMilesimos: 3,
          declaredBaseMetal: BaseMetal.BRASS,
          reportRef: 'LAUDO-0001'
        },
        pieceWeights: { count: 1, weightG: 3.7 },
        expect: { status: 'WITHIN' },
        conferredDaysAgo: 40
      },
      {
        // Fora por peso (4,2 g contra 5 g com 5% de tolerância); abre a ocorrência.
        key: 'out-weight',
        supplier: 0,
        model: { dedicated: true, pieces: 3 },
        agreed: { weightG: 5, platingMilesimos: 2 },
        arrival: { measuredAvgWeightG: 4.2, declaredPlatingMilesimos: 2 },
        openOutOfSpec: true,
        expect: { status: 'OUT', out: 'weight' },
        conferredDaysAgo: 12
      },
      {
        // Fora por banho (2 milésimos contra 3).
        key: 'out-plating',
        supplier: 1,
        model: { own: 0 },
        agreed: { weightG: 3, platingMilesimos: 3 },
        arrival: {
          measuredAvgWeightG: 3.1,
          declaredPlatingMilesimos: 2,
          reportRef: 'LAUDO-0002'
        },
        expect: { status: 'OUT', out: 'plating' },
        conferredDaysAgo: 25
      },
      {
        // Fora por metal-base (veio latão, combinado zamac).
        key: 'out-metal',
        supplier: 1,
        model: { own: 1 },
        agreed: { weightG: 2.5, baseMetal: BaseMetal.ZAMAC, tolerancePct: 10 },
        arrival: {
          measuredAvgWeightG: 2.6,
          declaredBaseMetal: BaseMetal.BRASS
        },
        expect: { status: 'OUT', out: 'metal' },
        conferredDaysAgo: 8
      },
      {
        // Combinado cadastrado, nada registrado na chegada: sem conferência.
        key: 'not-conferred',
        supplier: 2,
        model: { own: 0 },
        agreed: {
          weightG: 3.5,
          platingMilesimos: 2.5,
          baseMetal: BaseMetal.COPPER
        },
        expect: { status: 'NOT_CONFERRED' }
      },
      {
        // Mesmo modelo, fornecedor 0: dentro do combinado dele.
        key: 'shared-0',
        supplier: 0,
        model: { shared: true },
        agreed: { weightG: 4, platingMilesimos: 3, baseMetal: BaseMetal.BRASS },
        arrival: {
          measuredAvgWeightG: 4.1,
          declaredPlatingMilesimos: 3,
          declaredBaseMetal: BaseMetal.BRASS
        },
        expect: { status: 'WITHIN' },
        conferredDaysAgo: 30
      },
      {
        // Mesmo modelo, fornecedor 1: combinado mais leve e fora por peso (3,2 g contra 3,6 g).
        key: 'shared-1',
        supplier: 1,
        model: { shared: true },
        agreed: {
          weightG: 3.6,
          platingMilesimos: 2,
          baseMetal: BaseMetal.ZAMAC
        },
        arrival: {
          measuredAvgWeightG: 3.2,
          declaredPlatingMilesimos: 2,
          declaredBaseMetal: BaseMetal.ZAMAC
        },
        expect: { status: 'OUT', out: 'weight' },
        conferredDaysAgo: 18
      }
    ]
  }
}

export interface SpecsPlanSummary {
  status: Record<ItemSpecStatus, number>
  outReasons: OutReason[]
  sharedModelSuppliers: number
  sharedModelAgreedDiffers: boolean
  pieceWeights: number
  outOfSpecOpens: number
  /** Motivos de qualidade que este seed cobre. */
  reasons: QualityReason[]
}

/** Resumo do plano: usado nos testes para provar a cobertura sem banco. */
export function summarizeSpecsPlan(plan: SpecsPlan): SpecsPlanSummary {
  const s: SpecsPlanSummary = {
    status: { WITHIN: 0, OUT: 0, NOT_CONFERRED: 0 },
    outReasons: [],
    sharedModelSuppliers: 0,
    sharedModelAgreedDiffers: false,
    pieceWeights: 0,
    outOfSpecOpens: 0,
    reasons: []
  }
  const shared = plan.items.filter((i) => 'shared' in i.model)
  s.sharedModelSuppliers = new Set(shared.map((i) => i.supplier)).size
  s.sharedModelAgreedDiffers =
    new Set(shared.map((i) => JSON.stringify(i.agreed))).size > 1
  for (const i of plan.items) {
    s.status[i.expect.status]++
    if (i.expect.out) s.outReasons.push(i.expect.out)
    if (i.pieceWeights) s.pieceWeights++
    if (i.openOutOfSpec) {
      s.outOfSpecOpens++
      s.reasons.push(QualityReason.OUT_OF_SPEC)
    }
  }
  return s
}

export interface SpecsSeedUseCases {
  upsertSpec: UpsertModelSupplierSpecUseCase
  upsertItem: UpsertBatchItemSpecUseCase
  setWeight: SetProductMeasuredWeightUseCase
  getItems: GetBatchItemSpecsUseCase
  outOfSpec: OpenOutOfSpecOccurrencesUseCase
}

/** Monta os casos de uso sobre um DataSource (o `open` de qualidade vem do Nest ou do teste). */
export function buildSpecsSeedUseCases(
  ds: DataSource,
  openOccurrence: OpenQualityOccurrenceUseCase
): SpecsSeedUseCases {
  const msRepo = new ModelSupplierSpecTypeOrmRepository(ds)
  const biRepo = new BatchItemSpecTypeOrmRepository(ds)
  return {
    upsertSpec: new UpsertModelSupplierSpecUseCase(msRepo),
    upsertItem: new UpsertBatchItemSpecUseCase(biRepo),
    setWeight: new SetProductMeasuredWeightUseCase(biRepo),
    getItems: new GetBatchItemSpecsUseCase(biRepo),
    outOfSpec: new OpenOutOfSpecOccurrencesUseCase(
      biRepo,
      new ItemPiecesTypeOrmQueryRepository(ds),
      openOccurrence
    )
  }
}

export interface SpecsSeedContext extends SpecsSeedUseCases {
  ds: DataSource
  /** Quem "abriu" a ocorrência (a administradora do seed). */
  userId: UUID
  /** Fornecedores curados, na ordem de `SUPPLIERS` do main.seed. */
  supplierIds: UUID[]
  daysAgo: (n: number) => Date
}

export interface SpecsSeedResult {
  items: number
  pieceWeights: number
  occurrences: number
  /** Preenchido quando o seed foi pulado (e por quê); nunca derruba o seed geral. */
  skipped?: string
}

const skippedSeed = (reason: string): SpecsSeedResult => ({
  items: 0,
  pieceWeights: 0,
  occurrences: 0,
  skipped: `seed de especificações pulado: ${reason}`
})

/** Data de parede em UTC, como as colunas `timestamp` do módulo (ver utc-now.ts). */
const utcWall = (d: Date): string => d.toISOString().replace('Z', '')

/**
 * Modelos de um fornecedor (com peça em lote dele), fora da amostra do
 * catálogo, em ordem estável. `excludeIds` evita reaproveitar modelo do plano.
 */
async function modelsOf(
  ds: DataSource,
  supplierId: UUID,
  catalogNames: string[]
): Promise<UUID[]> {
  const rows: { id: UUID }[] = await ds.query(
    `SELECT m.id
       FROM product_models m
       JOIN products p ON p.model_id = m.id
       JOIN batches b ON b.id = p.batch_id
      WHERE b.supplier_id = $1 AND NOT (m.name = ANY($2))
      GROUP BY m.id, m.name
     HAVING count(*) FILTER (WHERE p.status = 'IN_STOCK') >= 2
      ORDER BY m.name, m.id`,
    [supplierId, catalogNames]
  )
  return rows.map((r) => r.id)
}

/** Primeiro modelo (fora do catálogo) com peças em lote dos dois fornecedores. */
async function sharedModel(
  ds: DataSource,
  a: UUID,
  b: UUID,
  catalogNames: string[]
): Promise<UUID | null> {
  const rows: { id: UUID }[] = await ds.query(
    `SELECT m.id
       FROM product_models m
       JOIN products p ON p.model_id = m.id
       JOIN batches bt ON bt.id = p.batch_id
      WHERE bt.supplier_id IN ($1, $2) AND NOT (m.name = ANY($3))
      GROUP BY m.id, m.name
     HAVING count(DISTINCT bt.supplier_id) = 2
        AND count(*) FILTER (WHERE p.status = 'IN_STOCK') >= 4
      ORDER BY m.name, m.id
      LIMIT 1`,
    [a, b, catalogNames]
  )
  return rows[0]?.id ?? null
}

/** Lote do fornecedor com mais peças do modelo (empate: o mais antigo, depois o id). */
async function batchOf(
  ds: DataSource,
  supplierId: UUID,
  modelId: UUID
): Promise<UUID | null> {
  const rows: { id: UUID }[] = await ds.query(
    `SELECT b.id
       FROM batches b
       JOIN products p ON p.batch_id = b.id
      WHERE b.supplier_id = $1 AND p.model_id = $2
      GROUP BY b.id, b.arrival_date
      ORDER BY count(*) DESC, b.arrival_date, b.id
      LIMIT 1`,
    [supplierId, modelId]
  )
  return rows[0]?.id ?? null
}

export async function seedSpecs(
  ctx: SpecsSeedContext
): Promise<SpecsSeedResult> {
  const plan = buildSpecsPlan()
  const { ds } = ctx

  // Idempotência: o seed monta um cenário fechado. Se já existe combinado ou
  // conferência (segunda execução sem dev:reset), não empilha outro cenário.
  const [{ n: existing }] = await ds.query(
    `SELECT (SELECT count(*) FROM model_supplier_specs)
          + (SELECT count(*) FROM batch_item_specs)
          + (SELECT count(*) FROM quality_occurrences WHERE reason = 'OUT_OF_SPEC') AS n`
  )
  if (Number(existing) > 0) {
    return skippedSeed(
      'já existem combinados, conferências ou ocorrências fora do combinado; nada foi criado (use dev:reset para recomeçar).'
    )
  }

  const catalogNames = buildCatalogSample().map((i) => i.name)
  const needed = Math.max(...plan.items.map((i) => i.supplier)) + 1
  if (ctx.supplierIds.length < needed) {
    return skippedSeed(
      `faltam fornecedores curados (precisa de ${needed}); rode o seed completo.`
    )
  }
  let sharedId = await sharedModel(
    ds,
    ctx.supplierIds[0],
    ctx.supplierIds[1],
    catalogNames
  )
  // Sem volume (SEED_SCALE=small): cria o estoque mínimo em vez de pular.
  if (!sharedId) {
    const first = await provisionStock(
      ds,
      ctx.supplierIds[0],
      'especificações compartilhado',
      4
    )
    await provisionStock(ds, ctx.supplierIds[1], '', 4, first.modelId)
    sharedId = first.modelId
  }

  // Resolve modelo e lote de cada item antes de gravar qualquer coisa.
  const ownByIndex = new Map<number, UUID[]>()
  const resolved: { item: PlannedSpecItem; modelId: UUID; batchId: UUID }[] = []
  const taken = new Set<string>([sharedId])
  for (const item of plan.items) {
    const supplierId = ctx.supplierIds[item.supplier]
    let modelId: UUID
    let batchId: UUID | null = null
    if ('shared' in item.model) {
      modelId = sharedId
    } else if ('dedicated' in item.model) {
      const own = await provisionStock(
        ds,
        supplierId,
        `especificações ${item.key}`,
        item.model.pieces
      )
      modelId = own.modelId
      batchId = own.batchId
    } else {
      if (!ownByIndex.has(item.supplier)) {
        ownByIndex.set(
          item.supplier,
          (await modelsOf(ds, supplierId, catalogNames)).filter(
            (id) => !taken.has(id)
          )
        )
      }
      const list = ownByIndex.get(item.supplier)!
      // Poucos modelos elegíveis (sem volume): cria o que falta.
      while (list.length <= item.model.own)
        list.push(
          (
            await provisionStock(
              ds,
              supplierId,
              `especificações fornecedor ${item.supplier}`,
              4
            )
          ).modelId
        )
      modelId = list[item.model.own]
    }
    taken.add(modelId)
    batchId ??= await batchOf(ds, supplierId, modelId)
    if (!batchId) return skippedSeed(`sem lote do fornecedor ${supplierId}.`)
    resolved.push({ item, modelId, batchId })
  }

  let items = 0
  let pieceWeights = 0
  let occurrences = 0
  for (const { item, modelId, batchId } of resolved) {
    const supplierId = ctx.supplierIds[item.supplier]
    await ctx.upsertSpec.execute(modelId, supplierId, {
      agreedWeightG: item.agreed.weightG,
      agreedPlatingMilesimos: item.agreed.platingMilesimos,
      agreedBaseMetal: item.agreed.baseMetal,
      weightTolerancePct: item.agreed.tolerancePct
    })
    if (!item.arrival) continue
    await ctx.upsertItem.execute(batchId, modelId, { ...item.arrival })
    items++
    if (item.pieceWeights) {
      const pieces: { id: UUID }[] = await ds.query(
        `SELECT id FROM products
          WHERE batch_id = $1 AND model_id = $2 AND status = 'IN_STOCK'
          ORDER BY serial_number LIMIT $3`,
        [batchId, modelId, item.pieceWeights.count]
      )
      for (const p of pieces) {
        await ctx.setWeight.execute(p.id, item.pieceWeights.weightG)
        pieceWeights++
      }
    }
    await ds.query(
      `UPDATE batch_item_specs SET conferred_at = $1 WHERE batch_id = $2 AND model_id = $3`,
      [utcWall(ctx.daysAgo(item.conferredDaysAgo ?? 1)), batchId, modelId]
    )
    if (item.openOutOfSpec) {
      const result = await ctx.outOfSpec.execute(
        batchId,
        modelId,
        { note: 'Peso abaixo do combinado na chegada' },
        ctx.userId
      )
      occurrences += result.opened.length
    }
  }
  return { items, pieceWeights, occurrences }
}
