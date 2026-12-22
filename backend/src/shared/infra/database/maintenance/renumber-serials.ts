import { DataSource } from 'typeorm'

/**
 * Reescreve o número de série de todas as peças no formato atual (lote +
 * sigla da categoria + sigla do modelo + número contínuo por modelo), na ordem
 * de chegada. Muda a tag de peças já etiquetadas: feito para bancos de dev.
 */
export async function renumberSerials(ds: DataSource): Promise<number> {
  const [{ missing }] = await ds.query(
    `SELECT count(*)::int AS missing
       FROM products p
       LEFT JOIN product_models m ON m.id = p.model_id
       LEFT JOIN categories c ON c.id = m.category_id
      WHERE m.code IS NULL OR c.code IS NULL
         OR p.serial_number !~ '^[0-9]{4}[A-Z]{1,2}-'`
  )
  if (missing > 0) {
    throw new Error(
      `${missing} peça(s) sem sigla de modelo/categoria ou com lote ilegível; nada foi alterado.`
    )
  }
  const [, changed] = await ds.query(
    `WITH numbered AS (
       SELECT p.id, split_part(p.serial_number, '-', 1) AS batch_code,
              c.code || '-' || m.code AS codes,
              row_number() OVER (
                PARTITION BY m.id
                ORDER BY b.arrival_date, p.serial_number, p.id
              )::text AS n
         FROM products p
         JOIN product_models m ON m.id = p.model_id
         JOIN categories c ON c.id = m.category_id
         JOIN batches b ON b.id = p.batch_id
     )
     UPDATE products p
        SET serial_number = n.batch_code || '-' || n.codes || '-' ||
                            lpad(n.n, greatest(3, length(n.n)), '0')
       FROM numbered n
      WHERE n.id = p.id`
  )
  return changed
}
