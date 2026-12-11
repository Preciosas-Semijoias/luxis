import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Especificações do combinado e conferência na chegada (parte 2b).
 *
 * - `base_metal_enum` (BRASS, ZAMAC, COPPER, STEEL, OTHER);
 * - `model_supplier_specs`: combinado por (modelo, fornecedor);
 * - `batch_item_specs`: conferência do item de lote (lote x modelo) com a cópia
 *   do combinado; FKs RESTRICT (apagar fornecedor/modelo/lote com combinado ou
 *   conferência é barrado);
 * - `products.measured_weight_g`: peso da peça específica (anulável).
 * `down` remove tudo o que esta migração criou.
 */
export class CreateSpecsAndConference1789081200000
  implements MigrationInterface
{
  name = 'CreateSpecsAndConference1789081200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."base_metal_enum" AS ENUM('BRASS', 'ZAMAC', 'COPPER', 'STEEL', 'OTHER')`
    )
    await queryRunner.query(
      `CREATE TABLE "model_supplier_specs" (
        "id" uuid NOT NULL,
        "model_id" uuid NOT NULL,
        "supplier_id" uuid NOT NULL,
        "agreed_weight_g" numeric(8,3),
        "agreed_plating_milesimos" numeric(5,1),
        "agreed_base_metal" "public"."base_metal_enum",
        "weight_tolerance_pct" numeric(5,2) NOT NULL DEFAULT '5',
        CONSTRAINT "PK_model_supplier_specs" PRIMARY KEY ("id")
      )`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_model_supplier_specs_model_supplier" ON "model_supplier_specs" ("model_id", "supplier_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_model_supplier_specs_supplier_id" ON "model_supplier_specs" ("supplier_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "model_supplier_specs" ADD CONSTRAINT "FK_model_supplier_specs_model" FOREIGN KEY ("model_id") REFERENCES "product_models"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "model_supplier_specs" ADD CONSTRAINT "FK_model_supplier_specs_supplier" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "batch_item_specs" (
        "id" uuid NOT NULL,
        "batch_id" uuid NOT NULL,
        "model_id" uuid NOT NULL,
        "supplier_id" uuid NOT NULL,
        "agreed_weight_g" numeric(8,3),
        "agreed_plating_milesimos" numeric(5,1),
        "agreed_base_metal" "public"."base_metal_enum",
        "weight_tolerance_pct" numeric(5,2) NOT NULL DEFAULT '5',
        "measured_avg_weight_g" numeric(8,3),
        "declared_plating_milesimos" numeric(5,1),
        "declared_base_metal" "public"."base_metal_enum",
        "report_ref" text,
        "conferred_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_batch_item_specs" PRIMARY KEY ("id")
      )`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_batch_item_specs_batch_model" ON "batch_item_specs" ("batch_id", "model_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_batch_item_specs_model_id" ON "batch_item_specs" ("model_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_batch_item_specs_supplier_id" ON "batch_item_specs" ("supplier_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ADD CONSTRAINT "FK_batch_item_specs_batch" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ADD CONSTRAINT "FK_batch_item_specs_model" FOREIGN KEY ("model_id") REFERENCES "product_models"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ADD CONSTRAINT "FK_batch_item_specs_supplier" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `ALTER TABLE "products" ADD "measured_weight_g" numeric(8,3)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" DROP COLUMN "measured_weight_g"`
    )
    await queryRunner.query(`DROP TABLE "batch_item_specs"`)
    await queryRunner.query(`DROP TABLE "model_supplier_specs"`)
    await queryRunner.query(`DROP TYPE "public"."base_metal_enum"`)
  }
}
