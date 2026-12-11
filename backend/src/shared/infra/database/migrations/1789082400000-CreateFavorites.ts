import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Favoritos: `customer_favorites` (cliente logada, some junto com a conta) e
 * `anonymous_favorites` (aparelho anônimo por UUID aleatório, só para contar
 * interesse; sem IP). O limite de 100 por cliente/visitante é imposto pelo
 * serviço, dentro de transação com trava consultiva.
 */
export class CreateFavorites1789082400000 implements MigrationInterface {
  name = 'CreateFavorites1789082400000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "customer_favorites" (
        "customer_id" uuid NOT NULL,
        "product_model_id" uuid NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_customer_favorites" PRIMARY KEY ("customer_id", "product_model_id"),
        CONSTRAINT "FK_customer_favorites_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_customer_favorites_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_customer_favorites_product_model_id" ON "customer_favorites" ("product_model_id")`
    )
    await queryRunner.query(`
      CREATE TABLE "anonymous_favorites" (
        "visitor_id" uuid NOT NULL,
        "product_model_id" uuid NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_anonymous_favorites" PRIMARY KEY ("visitor_id", "product_model_id"),
        CONSTRAINT "FK_anonymous_favorites_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_anonymous_favorites_product_model_id" ON "anonymous_favorites" ("product_model_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_anonymous_favorites_last_seen_at" ON "anonymous_favorites" ("last_seen_at")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "anonymous_favorites"`)
    await queryRunner.query(`DROP TABLE "customer_favorites"`)
  }
}
