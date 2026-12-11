import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Endurece as regras de carrinho (revisão final):
 * - `cart_rule_customers.customer_id` e `cart_rule_redemptions.customer_id`
 *   passam a `ON DELETE CASCADE`: a lista de exclusivas não é registro
 *   financeiro e não pode travar o apagamento da cliente (LGPD). Resgate de
 *   cliente com venda nunca chega aqui (esse caminho anonimiza); o resgate sem
 *   venda (pedido confirmado cuja venda falhou e não devolveu) cairia no
 *   RESTRICT mesmo com o pedido em cascata, e o apagamento nunca terminaria.
 * - cupom sem limite por cliente ganha o padrão da spec: 1 uso por cliente.
 * - CHECKs: `order_items.discount >= 0`, `cart_rules.max_uses >= 1` e código
 *   normalizado (`code = UPPER(BTRIM(code))`), com os dados antigos
 *   normalizados antes.
 */
export class HardenCartRules1789082200000 implements MigrationInterface {
  name = 'HardenCartRules1789082200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cart_rule_customers" DROP CONSTRAINT "FK_cart_rule_customers_customer"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_customers" ADD CONSTRAINT "FK_cart_rule_customers_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE`
    )

    await queryRunner.query(
      `ALTER TABLE "cart_rule_redemptions" DROP CONSTRAINT "FK_cart_rule_redemptions_customer"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_redemptions" ADD CONSTRAINT "FK_cart_rule_redemptions_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE`
    )

    // dois códigos que só diferem em espaços nas pontas colidiriam depois de
    // normalizados: falha com a lista, para a administração resolver antes
    const clashes = (await queryRunner.query(
      `SELECT UPPER(BTRIM("code")) AS code FROM "cart_rules"
        WHERE "code" IS NOT NULL
        GROUP BY UPPER(BTRIM("code")) HAVING COUNT(*) > 1`
    )) as { code: string }[]
    if (clashes.length > 0) {
      throw new Error(
        `HardenCartRules: códigos de regra colidem depois de normalizar (trim + maiúsculas): ${clashes.map((c) => c.code).join(', ')}. Renomeie ou apague um de cada par e rode a migração de novo.`
      )
    }
    await queryRunner.query(
      `UPDATE "cart_rules" SET "per_customer_uses" = 1 WHERE "code" IS NOT NULL AND "per_customer_uses" IS NULL`
    )
    await queryRunner.query(
      `UPDATE "cart_rules" SET "code" = UPPER(BTRIM("code")) WHERE "code" IS NOT NULL AND "code" <> UPPER(BTRIM("code"))`
    )
    await queryRunner.query(
      `UPDATE "cart_rules" SET "max_uses" = 1 WHERE "max_uses" IS NOT NULL AND "max_uses" < 1`
    )
    await queryRunner.query(
      `UPDATE "order_items" SET "discount" = 0 WHERE "discount" < 0`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rules" ADD CONSTRAINT "CHK_cart_rules_max_uses" CHECK ("max_uses" IS NULL OR "max_uses" >= 1)`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rules" ADD CONSTRAINT "CHK_cart_rules_code" CHECK ("code" IS NULL OR "code" = UPPER(BTRIM("code")))`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" ADD CONSTRAINT "CHK_order_items_discount" CHECK ("discount" >= 0)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP CONSTRAINT "CHK_order_items_discount"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rules" DROP CONSTRAINT "CHK_cart_rules_code"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rules" DROP CONSTRAINT "CHK_cart_rules_max_uses"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_customers" DROP CONSTRAINT "FK_cart_rule_customers_customer"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_customers" ADD CONSTRAINT "FK_cart_rule_customers_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id")`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_redemptions" DROP CONSTRAINT "FK_cart_rule_redemptions_customer"`
    )
    await queryRunner.query(
      `ALTER TABLE "cart_rule_redemptions" ADD CONSTRAINT "FK_cart_rule_redemptions_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id")`
    )
    // o padrão de 1 uso por cliente e a normalização dos códigos não voltam
  }
}
