import { EntityManager } from 'typeorm'
import { batchCodeOf } from '@/modules/product/domain/value-objects/serial-number.vo'

// Travas consultivas da transação: duas gravações simultâneas nunca leem o
// mesmo "último número".
const lock = (manager: EntityManager, key: string) =>
  manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [key])

/** Posição da letra do lote: A = 0, Z = 25, AA = 26. */
const letterIndex = (letters: string) =>
  [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1

/** Código do próximo lote do mês (`1226C`): depois da maior letra em uso. */
export async function nextBatchCode(
  manager: EntityManager,
  arrivalDate: Date
): Promise<string> {
  const month = batchCodeOf(arrivalDate, 0).slice(0, 4)
  await lock(manager, `batch:${month}`)
  const rows: { letters: string }[] = await manager.query(
    `SELECT DISTINCT substring(serial_number from '^[0-9]{4}([A-Z]{1,2})-') AS letters
       FROM products WHERE serial_number LIKE $1`,
    [`${month}%`]
  )
  const last = Math.max(
    -1,
    ...rows.flatMap((r) => (r.letters ? [letterIndex(r.letters)] : []))
  )
  return batchCodeOf(arrivalDate, last + 1)
}

/**
 * Próximo número da tag (categoria + modelo). Conta entre todos os lotes: por
 * isso a tag identifica a peça sem o trecho do lote.
 */
export async function nextTagNumber(
  manager: EntityManager,
  categoryCode: string,
  modelCode: string
): Promise<number> {
  await lock(manager, `tag:${categoryCode}-${modelCode}`)
  const [{ last }]: { last: number }[] = await manager.query(
    `SELECT COALESCE(MAX(substring(serial_number from '-([0-9]{3,6})$')::int), 0) AS last
       FROM products
      WHERE split_part(serial_number, '-', 2) = $1
        AND split_part(serial_number, '-', 3) = $2`,
    [categoryCode, modelCode]
  )
  return last + 1
}
