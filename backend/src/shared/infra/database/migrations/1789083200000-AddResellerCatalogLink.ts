import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Link de catálogo da revendedora: código único em `users` e a origem
 * `CATALOG_LINK` nos pedidos.
 */
export class AddResellerCatalogLink1789083200000 implements MigrationInterface {
  name = 'AddResellerCatalogLink1789083200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "catalog_code" character varying(12)`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_users_catalog_code" ON "users" ("catalog_code") WHERE "catalog_code" IS NOT NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "CHK_orders_assigned_by"`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "CHK_orders_assigned_by" CHECK ("assigned_by" IN ('NEAREST','ROUND_ROBIN','FALLBACK_ADMIN','CATALOG_LINK'))`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "orders" SET "assigned_by" = 'FALLBACK_ADMIN' WHERE "assigned_by" = 'CATALOG_LINK'`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "CHK_orders_assigned_by"`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "CHK_orders_assigned_by" CHECK ("assigned_by" IN ('NEAREST','ROUND_ROBIN','FALLBACK_ADMIN'))`
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_users_catalog_code"`)
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "catalog_code"`)
  }
}
