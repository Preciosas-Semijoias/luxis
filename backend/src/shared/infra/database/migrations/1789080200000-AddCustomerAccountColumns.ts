import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Conta da cliente do site (ADR-2/ADR-4): e-mail (citext, único, NULL nas
 * antigas), CPF protegido (hash HMAC com índice único parcial, cifra e
 * máscara), CEP e coordenadas grosseiras, vínculo Cognito, consentimentos e
 * status. `name`/`phone` seguem como estão (nenhum NOT NULL novo). As linhas
 * existentes viram `LEGACY`.
 *
 * A extensão `citext` NÃO é removida na reversão (outras tabelas podem usá-la).
 */
export class AddCustomerAccountColumns1789080200000
  implements MigrationInterface
{
  name = 'AddCustomerAccountColumns1789080200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS citext`)
    await queryRunner.query(
      `ALTER TABLE "customers"
        ADD COLUMN "email" citext,
        ADD COLUMN "cpf_hash" character varying,
        ADD COLUMN "cpf_cipher" text,
        ADD COLUMN "cpf_mask" character varying(14),
        ADD COLUMN "cep" character varying(8),
        ADD COLUMN "lat" numeric(8,5),
        ADD COLUMN "lng" numeric(8,5),
        ADD COLUMN "cognito_sub" character varying,
        ADD COLUMN "marketing_consent" boolean NOT NULL DEFAULT false,
        ADD COLUMN "marketing_consent_at" TIMESTAMP,
        ADD COLUMN "terms_accepted_at" TIMESTAMP,
        ADD COLUMN "status" character varying(20) NOT NULL DEFAULT 'LEGACY'`
    )
    await queryRunner.query(
      `ALTER TABLE "customers" ADD CONSTRAINT "CHK_customers_status"
        CHECK ("status" IN ('LEGACY','PENDING_PROFILE','ACTIVE','DELETED'))`
    )
    // Vários NULL são permitidos; valores não nulos são únicos.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_customers_email" ON "customers" ("email")`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_customers_cpf_hash" ON "customers" ("cpf_hash") WHERE "cpf_hash" IS NOT NULL`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_customers_cognito_sub" ON "customers" ("cognito_sub") WHERE "cognito_sub" IS NOT NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_customers_cognito_sub"`)
    await queryRunner.query(`DROP INDEX "UQ_customers_cpf_hash"`)
    await queryRunner.query(`DROP INDEX "UQ_customers_email"`)
    await queryRunner.query(
      `ALTER TABLE "customers" DROP CONSTRAINT "CHK_customers_status"`
    )
    await queryRunner.query(
      `ALTER TABLE "customers"
        DROP COLUMN "status",
        DROP COLUMN "terms_accepted_at",
        DROP COLUMN "marketing_consent_at",
        DROP COLUMN "marketing_consent",
        DROP COLUMN "cognito_sub",
        DROP COLUMN "lng",
        DROP COLUMN "lat",
        DROP COLUMN "cep",
        DROP COLUMN "cpf_mask",
        DROP COLUMN "cpf_cipher",
        DROP COLUMN "cpf_hash",
        DROP COLUMN "email"`
    )
  }
}
