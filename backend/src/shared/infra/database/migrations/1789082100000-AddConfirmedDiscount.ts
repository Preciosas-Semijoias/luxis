import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Desfecho confirmado das regras de carrinho: `confirmed_discount` no item e na
 * regra aplicada guarda o desconto da VENDA (depois de regra perdida ou de
 * retirada de peças). Nulo = o pedido ainda não foi confirmado com este
 * desfecho (vale o desconto do pedido). Não há backfill: pedidos já
 * confirmados seguem mostrando o desconto do pedido.
 */
export class AddConfirmedDiscount1789082100000 implements MigrationInterface {
  name = 'AddConfirmedDiscount1789082100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "order_items" ADD COLUMN "confirmed_discount" numeric(12,2)`
    )
    await queryRunner.query(
      `ALTER TABLE "order_applied_rules" ADD COLUMN "confirmed_discount" numeric(12,2)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "order_applied_rules" DROP COLUMN "confirmed_discount"`
    )
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP COLUMN "confirmed_discount"`
    )
  }
}
