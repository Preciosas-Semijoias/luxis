import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Versão do texto de termos/privacidade aceito pela cliente (prova de qual
 * texto ela viu). NULL nas linhas existentes: o aceite anterior só tem a data.
 */
export class AddCustomerTermsVersion1789080500000
  implements MigrationInterface
{
  name = 'AddCustomerTermsVersion1789080500000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "customers" ADD COLUMN "terms_version" character varying(40)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "customers" DROP COLUMN "terms_version"`
    )
  }
}
