import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * `conferred_at` passa a ser nulo até o PUT do item trazer dado de conferência
 * (peso médio, milésimos, metal ou laudo). Só pesar uma peça cria a linha (cópia
 * do combinado) sem marcar o item como conferido.
 */
export class MakeBatchItemConferredAtNullable1789081400000
  implements MigrationInterface
{
  name = 'MakeBatchItemConferredAtNullable1789081400000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ALTER COLUMN "conferred_at" DROP NOT NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ALTER COLUMN "conferred_at" DROP DEFAULT`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Trade-off: o esquema antigo exige conferred_at, então toda linha era uma
    // conferência. Linha "só pesada" (sem nenhum dado de conferência) não é uma
    // conferência: apagá-la evita marcá-la como conferida (ela só guardava a
    // cópia do combinado, que nasce de novo na próxima pesagem ou conferência;
    // o peso das peças fica em products). Edições manuais do combinado em linhas
    // sem conferência também se perdem no rollback (a linha some inteira). Linha com dado e conferred_at nulo
    // (não deveria existir) recebe updated_at por causa do NOT NULL.
    await queryRunner.query(
      `DELETE FROM "batch_item_specs"
        WHERE "conferred_at" IS NULL
          AND "measured_avg_weight_g" IS NULL
          AND "declared_plating_milesimos" IS NULL
          AND "declared_base_metal" IS NULL
          AND "report_ref" IS NULL`
    )
    await queryRunner.query(
      `UPDATE "batch_item_specs" SET "conferred_at" = "updated_at" WHERE "conferred_at" IS NULL`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ALTER COLUMN "conferred_at" SET DEFAULT now()`
    )
    await queryRunner.query(
      `ALTER TABLE "batch_item_specs" ALTER COLUMN "conferred_at" SET NOT NULL`
    )
  }
}
