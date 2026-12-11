import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Revendedora: opt-in para receber contatos de clientes do site e
 * coordenadas GROSSEIRAS (derivadas do CEP da residência; a administração pode
 * corrigir). `last_lead_at` desempata o roteamento de leads. Nenhuma dessas
 * colunas sai em endpoint público.
 */
export class AddResellerLeadFields1789080300000 implements MigrationInterface {
  name = 'AddResellerLeadFields1789080300000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "leads_opt_in" boolean NOT NULL DEFAULT false`
    )
    await queryRunner.query(`ALTER TABLE "users" ADD "lat" numeric(8,5)`)
    await queryRunner.query(`ALTER TABLE "users" ADD "lng" numeric(8,5)`)
    await queryRunner.query(`ALTER TABLE "users" ADD "last_lead_at" TIMESTAMP`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "last_lead_at"`)
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "lng"`)
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "lat"`)
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "leads_opt_in"`)
  }
}
