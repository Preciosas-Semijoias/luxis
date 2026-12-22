/**
 * Estoque próprio dos seeds de qualidade e de especificações.
 *
 * Com `SEED_SCALE=small` (sem o volume) o estoque curado não tem peças
 * suficientes por modelo; em vez de pular, os seeds criam o mínimo de que
 * precisam: um modelo próprio (não publicado, fora da amostra do catálogo),
 * um lote do fornecedor e as peças em estoque. Só SQL de inserção; as regras
 * de negócio (abrir ocorrência, conferir) continuam pelos casos de uso.
 */
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'

/** Prefixo do nome dos modelos criados pelos seeds (nunca coincide com o catálogo de exemplo). */
export const SEED_STOCK_PREFIX = 'Seed'

export interface ProvisionedStock {
  modelId: UUID
  batchId: UUID
}

/** Cria um modelo próprio com `pieces` peças IN_STOCK num lote novo do fornecedor. */
export async function provisionStock(
  ds: DataSource,
  supplierId: UUID,
  label: string,
  pieces: number,
  /** Modelo já criado por uma chamada anterior (outro fornecedor); omitido = cria um novo. */
  existingModelId?: UUID
): Promise<ProvisionedStock> {
  const modelId = existingModelId ?? (randomUUID() as UUID)
  const batchId = randomUUID() as UUID
  if (!existingModelId) {
    const name = `${SEED_STOCK_PREFIX} ${label} ${modelId.slice(0, 4)}`
    const [category]: { id: string }[] = await ds.query(
      `SELECT id FROM categories ORDER BY name LIMIT 1`
    )
    await ds.query(
      `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug, code)
       VALUES ($1, $2, $3, $4, 30, 'https://placehold.co/400', $3, $5)`,
      [
        modelId,
        name,
        name.toLowerCase(),
        category?.id ?? randomUUID(),
        `S${modelId.slice(0, 4).toUpperCase()}`
      ]
    )
  }
  await ds.query(`INSERT INTO batches (id, supplier_id) VALUES ($1, $2)`, [
    batchId,
    supplierId
  ])
  const [{ n }] = await ds.query(
    `SELECT count(*)::int AS n FROM products WHERE serial_number LIKE '0126S-SEED-%'`
  )
  for (let i = 0; i < pieces; i++) {
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 10, 30, 'IN_STOCK')`,
      [
        randomUUID(),
        `0126S-SEED-PECA-${String(Number(n) + i + 1).padStart(3, '0')}`,
        modelId,
        batchId
      ]
    )
  }
  return { modelId, batchId }
}
