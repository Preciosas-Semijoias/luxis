import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Regras de carrinho (cupom, X leve Y, combo, faixas, primeira compra):
 * `cart_rules` (vigência, escopo, limites e `params` por tipo, validado no DTO),
 * `cart_rule_customers` (exclusiva de clientes), `cart_rule_redemptions`
 * (um resgate por regra e pedido) e `order_applied_rules` (foto do que foi
 * aplicado ao pedido, sobrevive à regra). O item do pedido guarda o desconto
 * rateado. O código do cupom é único sem diferenciar maiúsculas.
 */
export class CreateCartRules1789082000000 implements MigrationInterface {
  name = 'CreateCartRules1789082000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cart_rules" (
        "id" uuid NOT NULL,
        "name" varchar NOT NULL,
        "kind" varchar(16) NOT NULL,
        "code" text,
        "starts_at" TIMESTAMPTZ NOT NULL,
        "ends_at" TIMESTAMPTZ NOT NULL,
        "ended_at" TIMESTAMPTZ,
        "scope" jsonb NOT NULL DEFAULT '{"all": false, "models": [], "categories": []}',
        "exclude_promoted" boolean NOT NULL DEFAULT false,
        "stackable" boolean NOT NULL DEFAULT true,
        "priority" integer NOT NULL DEFAULT 100,
        "max_uses" integer,
        "uses_consumed" integer NOT NULL DEFAULT 0,
        "per_customer_uses" integer,
        "first_purchase_only" boolean NOT NULL DEFAULT false,
        "min_order_total" numeric(12,2),
        "min_items" integer,
        "params" jsonb NOT NULL,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cart_rules" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_cart_rules_kind" CHECK ("kind" IN ('ORDER_DISCOUNT','BUY_X_GET_Y','BUNDLE')),
        CONSTRAINT "CHK_cart_rules_window" CHECK ("ends_at" > "starts_at"),
        CONSTRAINT "CHK_cart_rules_uses" CHECK ("uses_consumed" >= 0 AND ("max_uses" IS NULL OR "uses_consumed" <= "max_uses")),
        CONSTRAINT "CHK_cart_rules_per_customer" CHECK ("per_customer_uses" IS NULL OR "per_customer_uses" >= 1),
        CONSTRAINT "FK_cart_rules_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id")
      )
    `)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_cart_rules_code_upper" ON "cart_rules" (UPPER("code")) WHERE "code" IS NOT NULL`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_cart_rules_window" ON "cart_rules" ("starts_at", "ends_at")`
    )

    await queryRunner.query(`
      CREATE TABLE "cart_rule_customers" (
        "rule_id" uuid NOT NULL,
        "customer_id" uuid NOT NULL,
        CONSTRAINT "PK_cart_rule_customers" PRIMARY KEY ("rule_id", "customer_id"),
        CONSTRAINT "FK_cart_rule_customers_rule" FOREIGN KEY ("rule_id") REFERENCES "cart_rules"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_cart_rule_customers_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_cart_rule_customers_customer_id" ON "cart_rule_customers" ("customer_id")`
    )

    await queryRunner.query(`
      CREATE TABLE "cart_rule_redemptions" (
        "id" uuid NOT NULL,
        "rule_id" uuid NOT NULL,
        "order_id" uuid NOT NULL,
        "customer_id" uuid NOT NULL,
        "discount" numeric(12,2) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cart_rule_redemptions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_cart_rule_redemptions_rule_order" UNIQUE ("rule_id", "order_id"),
        CONSTRAINT "FK_cart_rule_redemptions_rule" FOREIGN KEY ("rule_id") REFERENCES "cart_rules"("id"),
        CONSTRAINT "FK_cart_rule_redemptions_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_cart_rule_redemptions_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_cart_rule_redemptions_customer" ON "cart_rule_redemptions" ("rule_id", "customer_id")`
    )

    await queryRunner.query(`
      CREATE TABLE "order_applied_rules" (
        "id" uuid NOT NULL,
        "order_id" uuid NOT NULL,
        "rule_id" uuid,
        "code" text,
        "name" varchar NOT NULL,
        "total_discount" numeric(12,2) NOT NULL,
        CONSTRAINT "PK_order_applied_rules" PRIMARY KEY ("id"),
        CONSTRAINT "FK_order_applied_rules_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_order_applied_rules_rule" FOREIGN KEY ("rule_id") REFERENCES "cart_rules"("id") ON DELETE SET NULL
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_order_applied_rules_order_id" ON "order_applied_rules" ("order_id")`
    )

    await queryRunner.query(
      `ALTER TABLE "order_items" ADD "discount" numeric(12,2) NOT NULL DEFAULT 0`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "discount"`)
    await queryRunner.query(`DROP TABLE "order_applied_rules"`)
    await queryRunner.query(`DROP TABLE "cart_rule_redemptions"`)
    await queryRunner.query(`DROP TABLE "cart_rule_customers"`)
    await queryRunner.query(`DROP TABLE "cart_rules"`)
  }
}
