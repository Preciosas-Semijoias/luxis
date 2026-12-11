import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * FK `sales.customer_id -> customers.id` (LGPD, lacuna 4). A venda é registro
 * financeiro com prazo de guarda, então `ON DELETE RESTRICT`: o banco impede
 * apagar uma cliente que tem venda (a exclusão de conta anonimiza a linha em
 * vez de apagar, e o código só apaga quem não tem venda).
 *
 * Dados existentes: venda cujo `customer_id` aponta para cliente inexistente
 * (órfã) tem o vínculo zerado (`customer_id` já aceita NULL); a venda e seus
 * valores NÃO são apagados. A reversão só remove a FK; os vínculos zerados não
 * voltam.
 */
export class AddSalesCustomerForeignKey1789080600000
  implements MigrationInterface
{
  name = 'AddSalesCustomerForeignKey1789080600000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "sales" SET "customer_id" = NULL
        WHERE "customer_id" IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM "customers" c WHERE c."id" = "sales"."customer_id")`
    )
    await queryRunner.query(
      `ALTER TABLE "sales" ADD CONSTRAINT "FK_sales_customer"
        FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sales" DROP CONSTRAINT "FK_sales_customer"`
    )
  }
}
