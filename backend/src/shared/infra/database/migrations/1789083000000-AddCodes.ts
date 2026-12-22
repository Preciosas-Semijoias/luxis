import { MigrationInterface, QueryRunner } from 'typeorm'
import { categoryCodeFor, modelCodeFor } from '@/shared/domain/codes'

type Row = { id: string; name: string }

/**
 * Siglas de categoria e modelo, usadas na tag e no número de série. Preenche as
 * existentes sem repetir; as peças já cadastradas não mudam (ver
 * `serials:renumber`).
 */
export class AddCodes1789083000000 implements MigrationInterface {
  name = 'AddCodes1789083000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "categories" ADD COLUMN "code" character varying(4)`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD COLUMN "code" character varying(5)`
    )

    const categories: Row[] = await queryRunner.query(
      `SELECT id, name FROM "categories" ORDER BY name, id`
    )
    const taken = new Set<string>()
    for (const category of categories) {
      const code = categoryCodeFor(category.name, taken)
      taken.add(code)
      await queryRunner.query(
        `UPDATE "categories" SET "code" = $2 WHERE id = $1`,
        [category.id, code]
      )
    }

    const models: (Row & { category_id: string; category: string | null })[] =
      await queryRunner.query(
        `SELECT m.id, m.name, m.category_id, c.name AS category
           FROM "product_models" m LEFT JOIN "categories" c ON c.id = m.category_id
          ORDER BY m.name, m.id`
      )
    const takenByCategory = new Map<string, Set<string>>()
    for (const model of models) {
      const used = takenByCategory.get(model.category_id) ?? new Set<string>()
      takenByCategory.set(model.category_id, used)
      const code = modelCodeFor(model.name, model.category ?? '', used)
      used.add(code)
      await queryRunner.query(
        `UPDATE "product_models" SET "code" = $2 WHERE id = $1`,
        [model.id, code]
      )
    }

    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "UQ_categories_code" UNIQUE ("code")`
    )
    await queryRunner.query(
      `ALTER TABLE "product_models" ADD CONSTRAINT "UQ_product_models_category_code" UNIQUE ("category_id", "code")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_models" DROP CONSTRAINT "UQ_product_models_category_code", DROP COLUMN "code"`
    )
    await queryRunner.query(
      `ALTER TABLE "categories" DROP CONSTRAINT "UQ_categories_code", DROP COLUMN "code"`
    )
  }
}
