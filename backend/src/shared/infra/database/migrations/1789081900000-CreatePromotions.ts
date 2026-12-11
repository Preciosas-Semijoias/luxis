import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Promoções por peça (de/por): `promotions` (vigência e tipo) e
 * `promotion_targets` (alvo: modelo, categoria ou catálogo todo, com valor e
 * limite de unidades). O item do pedido passa a guardar o preço base e de qual
 * promoção/alvo veio o preço. As regras que dependem do tipo da promoção
 * (preço fixo só por modelo, percentual até 100) moram em gatilhos, porque o
 * tipo está em outra tabela.
 */
export class CreatePromotions1789081900000 implements MigrationInterface {
  name = 'CreatePromotions1789081900000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "promotions" (
        "id" uuid NOT NULL,
        "name" varchar NOT NULL,
        "kind" varchar(16) NOT NULL,
        "starts_at" TIMESTAMPTZ NOT NULL,
        "ends_at" TIMESTAMPTZ NOT NULL,
        "ended_at" TIMESTAMPTZ,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_promotions_kind" CHECK ("kind" IN ('FIXED_PRICE','PERCENT_OFF')),
        CONSTRAINT "CHK_promotions_window" CHECK ("ends_at" > "starts_at"),
        CONSTRAINT "FK_promotions_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_promotions_window" ON "promotions" ("starts_at", "ends_at")`
    )
    await queryRunner.query(`
      CREATE TABLE "promotion_targets" (
        "id" uuid NOT NULL,
        "promotion_id" uuid NOT NULL,
        "product_model_id" uuid,
        "category_id" uuid,
        "value" numeric(12,2) NOT NULL,
        "unit_limit" integer,
        "units_consumed" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_promotion_targets" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_promotion_targets_one_scope" CHECK ("product_model_id" IS NULL OR "category_id" IS NULL),
        CONSTRAINT "CHK_promotion_targets_value" CHECK ("value" > 0),
        CONSTRAINT "CHK_promotion_targets_limit_model" CHECK ("unit_limit" IS NULL OR "product_model_id" IS NOT NULL),
        CONSTRAINT "CHK_promotion_targets_limit_positive" CHECK ("unit_limit" IS NULL OR "unit_limit" >= 0),
        CONSTRAINT "CHK_promotion_targets_consumed" CHECK ("units_consumed" >= 0 AND ("unit_limit" IS NULL OR "units_consumed" <= "unit_limit")),
        CONSTRAINT "FK_promotion_targets_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_promotion_targets_product_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id"),
        CONSTRAINT "FK_promotion_targets_category" FOREIGN KEY ("category_id") REFERENCES "categories"("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_targets_promotion_id" ON "promotion_targets" ("promotion_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_targets_product_model_id" ON "promotion_targets" ("product_model_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_targets_category_id" ON "promotion_targets" ("category_id")`
    )

    await queryRunner.query(`
      CREATE FUNCTION "promotion_target_check"() RETURNS trigger AS $$
      DECLARE k varchar;
      BEGIN
        SELECT "kind" INTO k FROM "promotions" WHERE "id" = NEW."promotion_id";
        IF k = 'FIXED_PRICE' AND NEW."product_model_id" IS NULL THEN
          RAISE EXCEPTION 'promotion_targets: preco fixo exige product_model_id' USING ERRCODE = 'check_violation';
        END IF;
        IF k = 'PERCENT_OFF' AND NEW."value" > 100 THEN
          RAISE EXCEPTION 'promotion_targets: percentual acima de 100' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `)
    await queryRunner.query(`
      CREATE TRIGGER "TRG_promotion_targets_check"
        BEFORE INSERT OR UPDATE ON "promotion_targets"
        FOR EACH ROW EXECUTE FUNCTION "promotion_target_check"()
    `)
    await queryRunner.query(`
      CREATE FUNCTION "promotion_kind_check"() RETURNS trigger AS $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM "promotion_targets" t
           WHERE t."promotion_id" = NEW."id"
             AND ((NEW."kind" = 'FIXED_PRICE' AND t."product_model_id" IS NULL)
               OR (NEW."kind" = 'PERCENT_OFF' AND t."value" > 100))
        ) THEN
          RAISE EXCEPTION 'promotions: tipo incompativel com os alvos' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `)
    await queryRunner.query(`
      CREATE TRIGGER "TRG_promotions_kind_check"
        BEFORE UPDATE OF "kind" ON "promotions"
        FOR EACH ROW EXECUTE FUNCTION "promotion_kind_check"()
    `)

    await queryRunner.query(
      `ALTER TABLE "order_items" ADD "base_price" numeric(12,2)`
    )
    await queryRunner.query(`ALTER TABLE "order_items" ADD "promotion_id" uuid`)
    await queryRunner.query(
      `ALTER TABLE "order_items" ADD "promotion_target_id" uuid`
    )
    await queryRunner.query(
      `UPDATE "order_items" SET "base_price" = "unit_price"`
    )
    await queryRunner.query(`
      ALTER TABLE "order_items" ADD CONSTRAINT "FK_order_items_promotion"
        FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL
    `)
    await queryRunner.query(`
      ALTER TABLE "order_items" ADD CONSTRAINT "FK_order_items_promotion_target"
        FOREIGN KEY ("promotion_target_id") REFERENCES "promotion_targets"("id") ON DELETE SET NULL
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_order_items_promotion_target_id" ON "order_items" ("promotion_target_id")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_order_items_promotion_target_id"`)
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP CONSTRAINT "FK_order_items_promotion_target"`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP CONSTRAINT "FK_order_items_promotion"`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP COLUMN "promotion_target_id"`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP COLUMN "promotion_id"`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP COLUMN "base_price"`
    )
    await queryRunner.query(
      `DROP TRIGGER "TRG_promotions_kind_check" ON "promotions"`
    )
    await queryRunner.query(`DROP FUNCTION "promotion_kind_check"()`)
    await queryRunner.query(
      `DROP TRIGGER "TRG_promotion_targets_check" ON "promotion_targets"`
    )
    await queryRunner.query(`DROP FUNCTION "promotion_target_check"()`)
    await queryRunner.query(`DROP TABLE "promotion_targets"`)
    await queryRunner.query(`DROP TABLE "promotions"`)
  }
}
