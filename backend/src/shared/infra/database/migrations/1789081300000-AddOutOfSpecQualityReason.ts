import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Motivo de ocorrência de qualidade "Fora do combinado" (OUT_OF_SPEC).
 * A migração SÓ adiciona o valor: o Postgres não deixa usar um valor de enum
 * novo na mesma transação (o TypeORM roda as migrações pendentes numa só).
 * `down` não remove o valor (o Postgres não remove valor de enum).
 */
export class AddOutOfSpecQualityReason1789081300000
  implements MigrationInterface
{
  name = 'AddOutOfSpecQualityReason1789081300000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."quality_occurrences_reason_enum" ADD VALUE IF NOT EXISTS 'OUT_OF_SPEC'`
    )
  }

  public async down(): Promise<void> {
    // valores de enum não são removíveis no Postgres
  }
}
