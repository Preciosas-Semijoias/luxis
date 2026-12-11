import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Histórico de slugs de modelos: quando o admin edita o slug de um modelo já
 * publicado, o slug antigo vira alias (continua resolvendo no catálogo e nos
 * favoritos guardados no aparelho) e fica reservado contra outros modelos.
 */
export class CreateProductModelSlugHistory1789082500000
  implements MigrationInterface
{
  name = 'CreateProductModelSlugHistory1789082500000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "product_model_slug_history" (
        "slug" varchar(80) NOT NULL,
        "product_model_id" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_model_slug_history" PRIMARY KEY ("slug"),
        CONSTRAINT "FK_product_model_slug_history_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_product_model_slug_history_model" ON "product_model_slug_history" ("product_model_id")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "product_model_slug_history"`)
  }
}
