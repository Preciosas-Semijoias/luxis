import { MigrationInterface, QueryRunner } from 'typeorm'
import {
  ACCENT_FROM,
  ACCENT_TO
} from '@/modules/product-model/domain/model-identity-key'

/**
 * Um modelo por (nome normalizado, categoria). Une os duplicados existentes,
 * repontando as três tabelas que apontam ao modelo (products.model_id sem FK,
 * product_model_images e leads), e deixa o índice único para não nascerem de novo.
 *
 * Sobrevivente do grupo: publicado; depois o de mais peças; depois o de peça mais
 * antiga (modelos não têm created_at); por fim o menor id. Galeria: a do sobrevivente
 * primeiro, depois as dos descartados sem repetir URL, até 10 — o excedente fica em
 * product_model_merges.overflow_image_urls. suggested_price do sobrevivente passa a
 * ser o sale_price da peça mais recente do grupo. Tudo roda na transação da migração.
 *
 * `down` NÃO desfaz a união (os modelos descartados não são recriados): só remove
 * o índice, a coluna da chave e a tabela de registro.
 */
export class MergeDuplicateProductModels1789080800000
  implements MigrationInterface
{
  name = 'MergeDuplicateProductModels1789080800000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "product_model_merges" (
         "old_id" uuid NOT NULL,
         "old_slug" character varying(80) NOT NULL,
         "kept_id" uuid NOT NULL,
         "overflow_image_urls" text array NOT NULL DEFAULT '{}',
         "merged_at" TIMESTAMP NOT NULL DEFAULT now(),
         CONSTRAINT "PK_product_model_merges" PRIMARY KEY ("old_id")
       )`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_product_model_merges_old_slug" ON "product_model_merges" ("old_slug")`
    )

    await queryRunner.query(
      `ALTER TABLE "product_models" ADD "identity_key" character varying`
    )
    // A chave é calculada no banco por gatilho (uma só fonte da verdade): qualquer
    // INSERT/UPDATE do nome a recalcula, inclusive cargas de teste e SQL manual.
    await queryRunner.query(
      `CREATE FUNCTION "product_models_set_identity_key"() RETURNS trigger AS $$
       BEGIN
         NEW."identity_key" := btrim(regexp_replace(
           translate(lower(NEW."name"), '${ACCENT_FROM}', '${ACCENT_TO}'),
           '\\s+', ' ', 'g'));
         RETURN NEW;
       END $$ LANGUAGE plpgsql`
    )
    await queryRunner.query(
      `CREATE TRIGGER "TRG_product_models_identity_key"
         BEFORE INSERT OR UPDATE OF "name" ON "product_models"
         FOR EACH ROW EXECUTE FUNCTION "product_models_set_identity_key"()`
    )
    await queryRunner.query(`UPDATE "product_models" SET "name" = "name"`)

    // Ranking dentro de cada (chave, categoria): rn = 1 é o sobrevivente.
    await queryRunner.query(
      `CREATE TEMP TABLE "_pm_rank" ON COMMIT DROP AS
       SELECT pm."id", pm."identity_key", pm."category_id",
              row_number() OVER (
                PARTITION BY pm."identity_key", pm."category_id"
                ORDER BY (pm."published_at" IS NOT NULL) DESC,
                         COALESCE(pc."n", 0) DESC,
                         COALESCE(pc."first_at", 'infinity'::timestamp) ASC,
                         pm."id" ASC) AS "rn"
         FROM "product_models" pm
         LEFT JOIN (SELECT "model_id", count(*) AS "n", min("created_at") AS "first_at"
                      FROM "products" GROUP BY "model_id") pc ON pc."model_id" = pm."id"`
    )
    await queryRunner.query(
      `CREATE TEMP TABLE "_pm_map" ON COMMIT DROP AS
       SELECT o."id" AS "old_id", k."id" AS "kept_id", o."rn" AS "old_rn"
         FROM "_pm_rank" o
         JOIN "_pm_rank" k ON k."identity_key" = o."identity_key"
                          AND k."category_id" = o."category_id" AND k."rn" = 1
        WHERE o."rn" > 1`
    )

    await queryRunner.query(
      `INSERT INTO "product_model_merges" ("old_id", "old_slug", "kept_id")
       SELECT m."old_id", pm."slug", m."kept_id"
         FROM "_pm_map" m JOIN "product_models" pm ON pm."id" = m."old_id"`
    )

    await queryRunner.query(
      `UPDATE "products" p SET "model_id" = m."kept_id"
         FROM "_pm_map" m WHERE p."model_id" = m."old_id"`
    )
    await queryRunner.query(
      `UPDATE "leads" l SET "product_model_id" = m."kept_id"
         FROM "_pm_map" m WHERE l."product_model_id" = m."old_id"`
    )

    // Galeria: sobrevivente (ord 0) e depois os descartados na ordem do ranking.
    await queryRunner.query(
      `CREATE TEMP TABLE "_pm_img" ON COMMIT DROP AS
       SELECT x."kept_id", x."old_id", x."url", x."alt",
              row_number() OVER (PARTITION BY x."kept_id" ORDER BY x."ord", x."position") AS "n"
         FROM (
           SELECT s.*, row_number() OVER (
                    PARTITION BY s."kept_id", s."url" ORDER BY s."ord", s."position") AS "dup"
             FROM (
               SELECT m."kept_id", i."product_model_id" AS "old_id", i."url", i."alt", i."position",
                      CASE WHEN i."product_model_id" = m."kept_id" THEN 0 ELSE m."old_rn" END AS "ord"
                 FROM (SELECT DISTINCT "kept_id", "kept_id" AS "old_id", 1 AS "old_rn" FROM "_pm_map"
                       UNION ALL SELECT "kept_id", "old_id", "old_rn" FROM "_pm_map") m
                 JOIN "product_model_images" i ON i."product_model_id" = m."old_id"
             ) s
         ) x WHERE x."dup" = 1`
    )
    await queryRunner.query(
      `DELETE FROM "product_model_images"
        WHERE "product_model_id" IN (SELECT DISTINCT "kept_id" FROM "_pm_map")`
    )
    await queryRunner.query(
      `INSERT INTO "product_model_images" ("product_model_id", "url", "alt", "position")
       SELECT "kept_id", "url", "alt", "n" - 1 FROM "_pm_img" WHERE "n" <= 10`
    )
    await queryRunner.query(
      `UPDATE "product_model_merges" mg SET "overflow_image_urls" = s."urls"
         FROM (SELECT "old_id", array_agg("url" ORDER BY "n") AS "urls"
                 FROM "_pm_img" WHERE "n" > 10 AND "old_id" <> "kept_id"
                GROUP BY "old_id") s
        WHERE mg."old_id" = s."old_id"`
    )

    await queryRunner.query(
      `UPDATE "product_models" pm SET "suggested_price" = x."sale_price"
         FROM (SELECT DISTINCT ON ("model_id") "model_id", "sale_price"
                 FROM "products"
                WHERE "model_id" IN (SELECT DISTINCT "kept_id" FROM "_pm_map")
                ORDER BY "model_id", "created_at" DESC, "id") x
        WHERE pm."id" = x."model_id"`
    )

    await queryRunner.query(
      `DELETE FROM "product_models" WHERE "id" IN (SELECT "old_id" FROM "_pm_map")`
    )

    await queryRunner.query(
      `ALTER TABLE "product_models" ALTER COLUMN "identity_key" SET NOT NULL`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_product_models_identity_category"
         ON "product_models" ("identity_key", "category_id")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_product_models_identity_category"`)
    await queryRunner.query(
      `DROP TRIGGER "TRG_product_models_identity_key" ON "product_models"`
    )
    await queryRunner.query(`DROP FUNCTION "product_models_set_identity_key"()`)
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP COLUMN "identity_key"`
    )
    await queryRunner.query(`DROP TABLE "product_model_merges"`)
  }
}
