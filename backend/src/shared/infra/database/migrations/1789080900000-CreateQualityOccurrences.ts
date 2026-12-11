import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Ocorrências de qualidade e remessas ao fornecedor (parte 2).
 *
 * - `products_status_enum` ganha QUARANTINE, AT_SUPPLIER e LOST. A migração SÓ
 *   adiciona os valores: o Postgres (12+) aceita `ADD VALUE` dentro de transação,
 *   mas não deixa USAR o valor novo na mesma transação (o TypeORM roda todas as
 *   migrações pendentes numa só). Nenhuma linha daqui nem de migração posterior
 *   pode gravar esses estados enquanto a transação estiver aberta.
 * - quality_occurrences: no máximo uma ocorrência OPEN por peça (índice único parcial).
 * - supplier_dispatches / supplier_dispatch_items: remessa a um fornecedor; apagar
 *   a remessa apaga os itens, mas a ocorrência nunca é apagada por baixo (RESTRICT).
 *
 * `down` primeiro devolve a IN_STOCK as peças em QUARANTINE, AT_SUPPLIER ou LOST
 * (o código anterior não conhece esses valores, que ficam no enum porque o
 * Postgres não remove valor de enum) e depois remove as tabelas e os tipos
 * novos. LOST volta a IN_STOCK por não existir estado equivalente: peças
 * perdidas reaparecem no estoque e precisam de conferência manual depois de um
 * rollback.
 */
export class CreateQualityOccurrences1789080900000
  implements MigrationInterface
{
  name = 'CreateQualityOccurrences1789080900000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const value of ['QUARANTINE', 'AT_SUPPLIER', 'LOST']) {
      await queryRunner.query(
        `ALTER TYPE "public"."products_status_enum" ADD VALUE IF NOT EXISTS '${value}'`
      )
    }

    await queryRunner.query(
      `CREATE TYPE "public"."quality_occurrences_reason_enum" AS ENUM('DAMAGE', 'TARNISH', 'TONE_MISMATCH', 'OTHER')`
    )
    await queryRunner.query(
      `CREATE TYPE "public"."quality_occurrences_origin_enum" AS ENUM('ARRIVAL', 'LATER')`
    )
    await queryRunner.query(
      `CREATE TYPE "public"."quality_occurrences_status_enum" AS ENUM('OPEN', 'CLOSED', 'CANCELLED')`
    )
    await queryRunner.query(
      `CREATE TYPE "public"."quality_occurrences_outcome_enum" AS ENUM('REBATHED', 'EXCHANGED', 'REFUNDED', 'UNRESOLVED_LOSS')`
    )
    await queryRunner.query(
      `CREATE TYPE "public"."supplier_dispatches_status_enum" AS ENUM('OPEN', 'SENT', 'CLOSED')`
    )

    await queryRunner.query(
      `CREATE TABLE "quality_occurrences" (
        "id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "reason" "public"."quality_occurrences_reason_enum" NOT NULL,
        "reason_note" character varying,
        "origin" "public"."quality_occurrences_origin_enum" NOT NULL,
        "return_id" uuid,
        "status" "public"."quality_occurrences_status_enum" NOT NULL,
        "outcome" "public"."quality_occurrences_outcome_enum",
        "rebath_cost" numeric(10,2) NOT NULL DEFAULT '0',
        "refund_amount" numeric(10,2),
        "exchange_product_id" uuid,
        "opened_by" uuid NOT NULL,
        "opened_at" TIMESTAMP NOT NULL DEFAULT now(),
        "closed_at" TIMESTAMP,
        CONSTRAINT "PK_quality_occurrences" PRIMARY KEY ("id")
      )`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_quality_occurrences_product_id" ON "quality_occurrences" ("product_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_quality_occurrences_status" ON "quality_occurrences" ("status")`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_quality_occurrences_open_product" ON "quality_occurrences" ("product_id") WHERE "status" = 'OPEN'`
    )
    await queryRunner.query(
      `ALTER TABLE "quality_occurrences" ADD CONSTRAINT "FK_quality_occurrences_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "quality_occurrences" ADD CONSTRAINT "FK_quality_occurrences_return" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "quality_occurrences" ADD CONSTRAINT "FK_quality_occurrences_exchange_product" FOREIGN KEY ("exchange_product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "supplier_dispatches" (
        "id" uuid NOT NULL,
        "supplier_id" uuid NOT NULL,
        "status" "public"."supplier_dispatches_status_enum" NOT NULL,
        "notes" character varying,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "sent_at" TIMESTAMP,
        "closed_at" TIMESTAMP,
        CONSTRAINT "PK_supplier_dispatches" PRIMARY KEY ("id")
      )`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_supplier_dispatches_supplier_id" ON "supplier_dispatches" ("supplier_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "supplier_dispatches" ADD CONSTRAINT "FK_supplier_dispatches_supplier" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "supplier_dispatch_items" (
        "id" uuid NOT NULL,
        "dispatch_id" uuid NOT NULL,
        "occurrence_id" uuid NOT NULL,
        "sent_at" TIMESTAMP,
        "returned_at" TIMESTAMP,
        CONSTRAINT "PK_supplier_dispatch_items" PRIMARY KEY ("id")
      )`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_supplier_dispatch_items_dispatch_occurrence" ON "supplier_dispatch_items" ("dispatch_id", "occurrence_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_supplier_dispatch_items_occurrence_id" ON "supplier_dispatch_items" ("occurrence_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "supplier_dispatch_items" ADD CONSTRAINT "FK_supplier_dispatch_items_dispatch" FOREIGN KEY ("dispatch_id") REFERENCES "supplier_dispatches"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "supplier_dispatch_items" ADD CONSTRAINT "FK_supplier_dispatch_items_occurrence" FOREIGN KEY ("occurrence_id") REFERENCES "quality_occurrences"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // IN_STOCK existe desde a criação do enum; os estados novos só existem para
    // o código desta parte. Casting para texto: o valor novo não pode ser
    // comparado no mesmo contexto de transação em que foi criado, mas aqui o
    // enum já está committed (migração anterior) e a comparação é segura.
    await queryRunner.query(
      `UPDATE "products" SET "status" = 'IN_STOCK'
        WHERE "status"::text IN ('QUARANTINE', 'AT_SUPPLIER', 'LOST')`
    )
    await queryRunner.query(`DROP TABLE "supplier_dispatch_items"`)
    await queryRunner.query(`DROP TABLE "supplier_dispatches"`)
    await queryRunner.query(`DROP TABLE "quality_occurrences"`)
    await queryRunner.query(
      `DROP TYPE "public"."supplier_dispatches_status_enum"`
    )
    await queryRunner.query(
      `DROP TYPE "public"."quality_occurrences_outcome_enum"`
    )
    await queryRunner.query(
      `DROP TYPE "public"."quality_occurrences_status_enum"`
    )
    await queryRunner.query(
      `DROP TYPE "public"."quality_occurrences_origin_enum"`
    )
    await queryRunner.query(
      `DROP TYPE "public"."quality_occurrences_reason_enum"`
    )
  }
}
