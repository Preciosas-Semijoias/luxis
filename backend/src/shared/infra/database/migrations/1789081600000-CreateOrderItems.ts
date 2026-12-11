import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Pedido passa a ter itens (`order_items`). Cada pedido existente (um modelo só)
 * vira um item de quantidade 1 com o preço sugerido atual do modelo e é marcado
 * `migrated`. `orders.items_key` (md5 do carrinho) sustenta a idempotência e a
 * substituição de pedidos; `orders.product_model_id` deixa de existir.
 */
export class CreateOrderItems1789081600000 implements MigrationInterface {
  name = 'CreateOrderItems1789081600000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "order_items" (
        "id" uuid NOT NULL,
        "order_id" uuid NOT NULL,
        "product_model_id" uuid NOT NULL,
        "quantity" integer NOT NULL,
        "unit_price" numeric(10,2) NOT NULL,
        "availability" varchar(10) NOT NULL DEFAULT 'UNKNOWN',
        "retired_quantity" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_order_items" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_order_items_quantity" CHECK ("quantity" >= 1),
        CONSTRAINT "CHK_order_items_availability" CHECK ("availability" IN ('UNKNOWN','HAVE','MISSING')),
        CONSTRAINT "CHK_order_items_retired" CHECK ("retired_quantity" BETWEEN 0 AND "quantity"),
        CONSTRAINT "FK_order_items_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_items_product_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_order_items_order_id" ON "order_items" ("order_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_order_items_product_model_id" ON "order_items" ("product_model_id")`
    )
    await queryRunner.query(`
      INSERT INTO "order_items" ("id", "order_id", "product_model_id", "quantity", "unit_price")
      SELECT uuid_generate_v4(), o."id", o."product_model_id", 1, COALESCE(pm."suggested_price", 0)
        FROM "orders" o
        JOIN "product_models" pm ON pm."id" = o."product_model_id"
    `)
    await queryRunner.query(`ALTER TABLE "orders" ADD "items_key" varchar(32)`)
    await queryRunner.query(
      `UPDATE "orders" SET "items_key" = md5("product_model_id"::text || ':1')`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "items_key" SET NOT NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ADD "migrated" boolean NOT NULL DEFAULT false`
    )
    await queryRunner.query(`UPDATE "orders" SET "migrated" = true`)
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_orders_customer_model_created"`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "FK_orders_product_model"`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN "product_model_id"`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_orders_customer_items_created" ON "orders" ("customer_id", "items_key", "created_at")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_orders_customer_items_created"`)
    await queryRunner.query(`ALTER TABLE "orders" ADD "product_model_id" uuid`)
    // volta o primeiro item de cada pedido (pedidos com vários itens perdem os demais)
    await queryRunner.query(`
      UPDATE "orders" o SET "product_model_id" = (
        SELECT i."product_model_id" FROM "order_items" i
         WHERE i."order_id" = o."id" ORDER BY i."id" LIMIT 1)
    `)
    await queryRunner.query(
      `DELETE FROM "orders" WHERE "product_model_id" IS NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "product_model_id" SET NOT NULL`
    )
    await queryRunner.query(`
      ALTER TABLE "orders" ADD CONSTRAINT "FK_orders_product_model"
        FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id") ON DELETE CASCADE
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_orders_customer_model_created" ON "orders" ("customer_id", "product_model_id", "created_at")`
    )
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "migrated"`)
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "items_key"`)
    await queryRunner.query(`DROP TABLE "order_items"`)
  }
}
