import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Remessa ao fornecedor ganha o estado CANCELLED (remessa OPEN abandonada).
 * A migração SÓ adiciona o valor: o Postgres não deixa usar um valor de enum
 * novo na mesma transação (o TypeORM roda as migrações pendentes numa só).
 * `down` não remove o valor (o Postgres não remove valor de enum).
 */
export class AddCancelledToSupplierDispatchStatus1789081000000
  implements MigrationInterface
{
  name = 'AddCancelledToSupplierDispatchStatus1789081000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."supplier_dispatches_status_enum" ADD VALUE IF NOT EXISTS 'CANCELLED'`
    )
  }

  public async down(): Promise<void> {
    // valores de enum não são removíveis no Postgres
  }
}
