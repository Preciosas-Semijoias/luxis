import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Campanhas sazonais: janela `[starts_at, ends_at)`, paleta (chave do catálogo
 * fechado do backend), cabeçalho do site em 3 modos, imagens desktop/celular
 * com ponto de foco e bloco opcional da home. A regra de "uma ativa por vez"
 * (janelas sem cruzamento) é imposta pelo repositório sob trava consultiva;
 * aqui ficam só os CHECKs de formato.
 */
export class CreateCampaigns1789082600000 implements MigrationInterface {
  name = 'CreateCampaigns1789082600000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "campaigns" (
        "id" uuid NOT NULL,
        "name" varchar NOT NULL,
        "slug" varchar NOT NULL,
        "starts_at" TIMESTAMPTZ NOT NULL,
        "ends_at" TIMESTAMPTZ NOT NULL,
        "palette" varchar(32) NOT NULL,
        "header_mode" varchar(8) NOT NULL,
        "title" varchar,
        "subtitle" varchar,
        "button_label" varchar,
        "hero_side" varchar(5),
        "desktop_image_url" varchar,
        "desktop_focus_x" smallint NOT NULL DEFAULT 50,
        "desktop_focus_y" smallint NOT NULL DEFAULT 50,
        "mobile_image_url" varchar,
        "mobile_focus_x" smallint NOT NULL DEFAULT 50,
        "mobile_focus_y" smallint NOT NULL DEFAULT 50,
        "home_title" varchar,
        "home_text" text,
        "home_desktop_image_url" varchar,
        "home_mobile_image_url" varchar,
        "archived_at" TIMESTAMPTZ,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_campaigns" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_campaigns_window" CHECK ("ends_at" > "starts_at"),
        CONSTRAINT "CHK_campaigns_header_mode" CHECK ("header_mode" IN ('TEXT','BANNER','HERO')),
        CONSTRAINT "CHK_campaigns_hero_side" CHECK ("hero_side" IN ('LEFT','RIGHT')),
        CONSTRAINT "CHK_campaigns_focus" CHECK ("desktop_focus_x" BETWEEN 0 AND 100 AND "desktop_focus_y" BETWEEN 0 AND 100 AND "mobile_focus_x" BETWEEN 0 AND 100 AND "mobile_focus_y" BETWEEN 0 AND 100),
        CONSTRAINT "FK_campaigns_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id")
      )
    `)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_campaigns_slug" ON "campaigns" ("slug")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_campaigns_window" ON "campaigns" ("starts_at", "ends_at")`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "campaigns"`)
  }
}
