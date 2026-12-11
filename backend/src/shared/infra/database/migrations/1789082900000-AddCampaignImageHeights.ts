import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Altura máxima da imagem do cabeçalho da campanha no site (px), por aparelho.
 * A imagem passa a aparecer inteira, sem recorte, dentro dessa altura; a
 * administradora escolhe o valor (120 a 900 px).
 */
export class AddCampaignImageHeights1789082900000
  implements MigrationInterface
{
  name = 'AddCampaignImageHeights1789082900000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "campaigns"
        ADD COLUMN "desktop_height" smallint NOT NULL DEFAULT 420,
        ADD COLUMN "mobile_height" smallint NOT NULL DEFAULT 360,
        ADD CONSTRAINT "CHK_campaigns_image_height"
          CHECK ("desktop_height" BETWEEN 120 AND 900 AND "mobile_height" BETWEEN 120 AND 900)
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "campaigns"
        DROP CONSTRAINT "CHK_campaigns_image_height",
        DROP COLUMN "mobile_height",
        DROP COLUMN "desktop_height"
    `)
  }
}
