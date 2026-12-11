import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Vínculo opcional de promoções e regras de carrinho (com ou sem código) a uma
 * campanha. Apagar a campanha deixa as ofertas soltas (SET NULL); arquivar não
 * apaga nada, então os vínculos permanecem.
 */
export class AddCampaignLinks1789082700000 implements MigrationInterface {
  name = 'AddCampaignLinks1789082700000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['promotions', 'cart_rules']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN "campaign_id" uuid`
      )
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_campaign" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE SET NULL`
      )
      await queryRunner.query(
        `CREATE INDEX "IDX_${table}_campaign_id" ON "${table}" ("campaign_id")`
      )
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['cart_rules', 'promotions']) {
      await queryRunner.query(`DROP INDEX "IDX_${table}_campaign_id"`)
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_campaign"`
      )
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "campaign_id"`
      )
    }
  }
}
