import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Configurações do site institucional: tabela de linha única (id = 1, travado
 * por CHECK). A migração já insere a linha com os padrões; o WhatsApp
 * 5500000000000 é placeholder até a administradora cadastrar o real.
 */
export class CreateSiteSettings1789080100000 implements MigrationInterface {
  name = 'CreateSiteSettings1789080100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "site_settings" (
        "id" smallint NOT NULL DEFAULT 1,
        "admin_whatsapp" character varying(13) NOT NULL DEFAULT '5500000000000',
        "radius_km" integer NOT NULL DEFAULT 30,
        "tie_band_km" numeric(5,2) NOT NULL DEFAULT 1,
        "instagram_url" character varying NOT NULL DEFAULT 'https://www.instagram.com/preciosastt_semijoias/',
        "business_name" character varying NOT NULL DEFAULT 'Preciosas Semijoias',
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_site_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_site_settings_single_row" CHECK ("id" = 1)
      )`
    )
    await queryRunner.query(`INSERT INTO "site_settings" ("id") VALUES (1)`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "site_settings"`)
  }
}
