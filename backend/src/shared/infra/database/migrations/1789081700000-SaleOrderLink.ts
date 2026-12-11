import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Venda criada a partir de um pedido: `sales.order_id` (some se o pedido for
 * apagado) e o preço aplicado por peça em `sale_products.applied_price`. Sem
 * `applied_price`, vale o `salePrice` da peça; vendas antigas não mudam.
 */
export class SaleOrderLink1789081700000 implements MigrationInterface {
  name = 'SaleOrderLink1789081700000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sales" ADD "order_id" uuid`)
    await queryRunner.query(
      `ALTER TABLE "sales" ADD CONSTRAINT "FK_sales_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_sales_order_id" ON "sales" ("order_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "sale_products" ADD "applied_price" numeric(10,2)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sale_products" DROP COLUMN "applied_price"`
    )
    await queryRunner.query(`DROP INDEX "IDX_sales_order_id"`)
    await queryRunner.query(
      `ALTER TABLE "sales" DROP CONSTRAINT "FK_sales_order"`
    )
    await queryRunner.query(`ALTER TABLE "sales" DROP COLUMN "order_id"`)
  }
}
