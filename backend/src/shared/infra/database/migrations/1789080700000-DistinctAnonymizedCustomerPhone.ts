import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Telefone das clientes já anonimizadas: troca o `00000000000` compartilhado
 * por um marcador por linha (`00` + 11 dígitos derivados do id; mesma regra de
 * `anonymizedPhoneFor`). Só mexe em `status = 'DELETED'` com o valor antigo.
 * A reversão volta ao valor compartilhado.
 */
export class DistinctAnonymizedCustomerPhone1789080700000
  implements MigrationInterface
{
  name = 'DistinctAnonymizedCustomerPhone1789080700000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "customers"
          SET "phone" = '00' || lpad(
            ((('x' || substr(md5("id"::text), 1, 10))::bit(40)::bigint) % 100000000000)::text,
            11, '0')
        WHERE "status" = 'DELETED' AND "phone" = '00000000000'`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "customers" SET "phone" = '00000000000'
        WHERE "status" = 'DELETED' AND "phone" ~ '^00[0-9]{11}$'`
    )
  }
}
