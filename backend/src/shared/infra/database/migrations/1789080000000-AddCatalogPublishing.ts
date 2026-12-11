import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Publicação do catálogo: `product_models` ganha slug (único), published_at
 * (nulo = não publicado), is_featured e sort_order; nasce `product_model_images`
 * (galeria, posição 0 = foto principal). Modelos existentes recebem slug
 * gerado do nome (sem colisão) e o photo_url atual vira a imagem de posição 0.
 */

const MAX_SLUG = 80

/** Mesma regra do VO Slug: minúsculas, sem acento, [a-z0-9-], até 80. */
function slugify(text: string): string {
  const base = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/g, '')
  return base || 'modelo'
}

function withSuffix(base: string, n: number): string {
  const suffix = `-${n}`
  return `${base.slice(0, MAX_SLUG - suffix.length).replace(/-+$/g, '')}${suffix}`
}

export class AddCatalogPublishing1789080000000 implements MigrationInterface {
  name = 'AddCatalogPublishing1789080000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD "slug" character varying(80)`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD "published_at" TIMESTAMP`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD "is_featured" boolean NOT NULL DEFAULT false`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD "sort_order" integer NOT NULL DEFAULT 0`
    )

    // Slugs dos modelos existentes, em ordem determinística; colisão ganha -2, -3...
    const rows: { id: string; name: string }[] = await queryRunner.query(
      `SELECT "id", "name" FROM "product_models" ORDER BY "name", "id"`
    )
    const used = new Set<string>()
    for (const row of rows) {
      const base = slugify(row.name)
      let slug = base
      for (let n = 2; used.has(slug); n++) slug = withSuffix(base, n)
      used.add(slug)
      await queryRunner.query(
        `UPDATE "product_models" SET "slug" = $1 WHERE "id" = $2`,
        [slug, row.id]
      )
    }

    await queryRunner.query(
      `ALTER TABLE "product_models" ALTER COLUMN "slug" SET NOT NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD CONSTRAINT "UQ_product_models_slug" UNIQUE ("slug")`
    )
    // Índices parciais: só modelos publicados entram na consulta do catálogo.
    await queryRunner.query(
      `CREATE INDEX "IDX_product_models_published_at" ON "product_models" ("published_at") WHERE "published_at" IS NOT NULL`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_product_models_featured_sort" ON "product_models" ("is_featured", "sort_order") WHERE "published_at" IS NOT NULL`
    )

    await queryRunner.query(
      `CREATE TABLE "product_model_images" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "product_model_id" uuid NOT NULL,
        "url" character varying NOT NULL,
        "alt" character varying(200),
        "position" integer NOT NULL,
        CONSTRAINT "PK_product_model_images" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_model_images_model_position" UNIQUE ("product_model_id", "position"),
        CONSTRAINT "FK_product_model_images_model" FOREIGN KEY ("product_model_id")
          REFERENCES "product_models"("id") ON DELETE CASCADE
      )`
    )
    // photo_url atual vira a foto principal (posição 0) da galeria.
    await queryRunner.query(
      `INSERT INTO "product_model_images" ("product_model_id", "url", "alt", "position")
       SELECT "id", "photo_url", NULL, 0 FROM "product_models"
       WHERE "photo_url" IS NOT NULL AND "photo_url" <> ''`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "product_model_images"`)
    await queryRunner.query(`DROP INDEX "IDX_product_models_featured_sort"`)
    await queryRunner.query(`DROP INDEX "IDX_product_models_published_at"`)
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP CONSTRAINT "UQ_product_models_slug"`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP COLUMN "sort_order"`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP COLUMN "is_featured"`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP COLUMN "published_at"`
    )
    await queryRunner.query(`ALTER TABLE "product_models" DROP COLUMN "slug"`)
  }
}
