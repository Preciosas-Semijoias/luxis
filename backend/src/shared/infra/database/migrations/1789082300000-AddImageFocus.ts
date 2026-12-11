import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Ponto de foco por imagem do modelo (recorte 3:4 feito na exibição):
 * `focus_x`/`focus_y` em % (0-100), padrão 50/50 (centro). As imagens antigas
 * ficam no centro. O CHECK impede valor fora da faixa mesmo fora da API.
 */
export class AddImageFocus1789082300000 implements MigrationInterface {
  name = 'AddImageFocus1789082300000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_model_images" ADD COLUMN "focus_x" smallint NOT NULL DEFAULT 50, ADD COLUMN "focus_y" smallint NOT NULL DEFAULT 50`
    )
    await queryRunner.query(
      `ALTER TABLE "product_model_images" ADD CONSTRAINT "CHK_product_model_images_focus" CHECK ("focus_x" BETWEEN 0 AND 100 AND "focus_y" BETWEEN 0 AND 100)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_model_images" DROP CONSTRAINT "CHK_product_model_images_focus"`
    )
    await queryRunner.query(
      `ALTER TABLE "product_model_images" DROP COLUMN "focus_y", DROP COLUMN "focus_x"`
    )
  }
}
