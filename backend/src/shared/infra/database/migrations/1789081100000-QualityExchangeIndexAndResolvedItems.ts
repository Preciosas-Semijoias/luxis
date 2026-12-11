import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Ajustes da parte 2 (ocorrências de qualidade):
 * - índice parcial em `quality_occurrences.exchange_product_id`: a FK
 *   (ON DELETE SET NULL) e o filtro "peça nascida de troca" dos totais de lote
 *   consultam por essa coluna; só as linhas com troca entram no índice;
 * - itens de remessa antigos cuja ocorrência já foi resolvida (a peça voltou
 *   numa remessa de reenvio) ficam como conferidos: antes continuavam
 *   "pendentes" na remessa fechada.
 * `down` remove só o índice (a correção dos itens não tem como ser desfeita sem
 * perder informação, e o estado anterior era o inconsistente).
 */
export class QualityExchangeIndexAndResolvedItems1789081100000
  implements MigrationInterface
{
  name = 'QualityExchangeIndexAndResolvedItems1789081100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_quality_occurrences_exchange_product_id" ON "quality_occurrences" ("exchange_product_id") WHERE "exchange_product_id" IS NOT NULL`
    )
    await queryRunner.query(
      `UPDATE "supplier_dispatch_items" i
          SET "returned_at" = coalesce(o."closed_at", now())
         FROM "quality_occurrences" o
        WHERE o."id" = i."occurrence_id"
          AND o."status" = 'CLOSED'
          AND i."sent_at" IS NOT NULL
          AND i."returned_at" IS NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_quality_occurrences_exchange_product_id"`
    )
  }
}
