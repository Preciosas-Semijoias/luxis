import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * As paletas de campanha ganham nomes de cor (sem data comemorativa). Troca as
 * chaves antigas gravadas em `campaigns.palette` pelas novas, para nenhuma
 * campanha existente cair no tema padrão.
 */
const RENAMES: [string, string][] = [
  ['natal', 'vinho'],
  ['dia-das-maes', 'rosa'],
  ['pascoa', 'lavanda'],
  ['namorados', 'carmim'],
  ['black-friday', 'grafite'],
  ['verao', 'oceano'],
  ['outono', 'terracota']
]

export class RenameCampaignPalettes1789082800000 implements MigrationInterface {
  name = 'RenameCampaignPalettes1789082800000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) {
      await queryRunner.query(
        `UPDATE "campaigns" SET "palette" = $2 WHERE "palette" = $1`,
        [from, to]
      )
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) {
      await queryRunner.query(
        `UPDATE "campaigns" SET "palette" = $1 WHERE "palette" = $2`,
        [from, to]
      )
    }
  }
}
