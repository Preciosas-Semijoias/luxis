import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Lead vira Order (pedido): `leads` -> `orders`, SOLD -> CONFIRMED, e as colunas
 * de roteamento de `users` (`leads_opt_in`, `last_lead_at`) ganham nome de pedido.
 * Só renomeia: nenhum dado muda além do status SOLD.
 */
const INDEXES = [
  'IDX_{}_reseller_status',
  'IDX_{}_customer_id',
  'IDX_{}_created_at',
  'IDX_{}_customer_model_created',
  'UQ_{}_code'
]
const CONSTRAINTS = [
  'FK_{}_customer',
  'FK_{}_product_model',
  'FK_{}_reseller',
  'CHK_{}_assigned_by',
  'PK_{}'
]
const name = (tpl: string, base: string) => tpl.replace('{}', base)

export class RenameLeadsToOrders1789081500000 implements MigrationInterface {
  name = 'RenameLeadsToOrders1789081500000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.rename(queryRunner, 'leads', 'orders')
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "CHK_orders_status"`
    )
    await queryRunner.query(
      `UPDATE "orders" SET "status" = 'CONFIRMED' WHERE "status" = 'SOLD'`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "CHK_orders_status" CHECK ("status" IN ('NEW','CONTACTED','CONFIRMED','LOST','EXPIRED'))`
    )
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "leads_opt_in" TO "orders_opt_in"`
    )
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "last_lead_at" TO "last_order_at"`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "last_order_at" TO "last_lead_at"`
    )
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "orders_opt_in" TO "leads_opt_in"`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "CHK_orders_status"`
    )
    await queryRunner.query(
      `UPDATE "orders" SET "status" = 'SOLD' WHERE "status" = 'CONFIRMED'`
    )
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "CHK_orders_status" CHECK ("status" IN ('NEW','CONTACTED','SOLD','LOST','EXPIRED'))`
    )
    await this.rename(queryRunner, 'orders', 'leads')
  }

  /** Renomeia a tabela e seus índices, constraints e FKs (nomes pelo padrão do repo). */
  private async rename(
    queryRunner: QueryRunner,
    from: string,
    to: string
  ): Promise<void> {
    await queryRunner.query(`ALTER TABLE "${from}" RENAME TO "${to}"`)
    for (const tpl of CONSTRAINTS)
      await queryRunner.query(
        `ALTER TABLE "${to}" RENAME CONSTRAINT "${name(tpl, from)}" TO "${name(tpl, to)}"`
      )
    // PK e UQ têm índice próprio: o do PK segue o RENAME CONSTRAINT.
    for (const tpl of INDEXES)
      await queryRunner.query(
        `ALTER INDEX "${name(tpl, from)}" RENAME TO "${name(tpl, to)}"`
      )
    await queryRunner.query(
      `ALTER TABLE "${to}" RENAME CONSTRAINT "CHK_${from}_status" TO "CHK_${to}_status"`
    )
  }
}
