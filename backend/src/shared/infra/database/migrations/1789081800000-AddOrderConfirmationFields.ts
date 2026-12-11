import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Confirmação do pedido: quando foi confirmado e, se a administração manteve o
 * preço do pedido em vez do preço atual do modelo, o motivo.
 */
export class AddOrderConfirmationFields1789081800000
  implements MigrationInterface
{
  name = 'AddOrderConfirmationFields1789081800000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD "confirmed_at" TIMESTAMP`)
    await queryRunner.query(`ALTER TABLE "orders" ADD "price_kept_reason" text`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN "price_kept_reason"`
    )
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "confirmed_at"`)
  }
}
