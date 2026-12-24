import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Versão do token de acesso da equipe: sobe a cada troca de senha e invalida
 * os JWTs emitidos antes. Começa em 0, o mesmo que um token sem a claim.
 */
export class AddUserTokenVersion1789083100000 implements MigrationInterface {
  name = 'AddUserTokenVersion1789083100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "token_version" integer NOT NULL DEFAULT '0'`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "token_version"`)
  }
}
