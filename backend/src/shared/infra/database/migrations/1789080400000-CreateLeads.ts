import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Leads (pedidos de contato da cliente do site). `reseller_id` nulo =
 * administração. `contacted_at` guarda a primeira mudança para CONTACTED
 * (KPI de tempo até o primeiro contato). O índice
 * (customer_id, product_model_id, created_at) sustenta a idempotência de 10 min.
 * Apagar a cliente apaga os leads dela (ADR-4c); apagar a revendedora devolve o
 * lead à administração (SET NULL).
 */
export class CreateLeads1789080400000 implements MigrationInterface {
  name = 'CreateLeads1789080400000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "leads" (
        "id" uuid NOT NULL,
        "code" character varying(6) NOT NULL,
        "customer_id" uuid NOT NULL,
        "product_model_id" uuid NOT NULL,
        "reseller_id" uuid,
        "assigned_by" character varying(20) NOT NULL,
        "distance_km" numeric(7,2),
        "status" character varying(20) NOT NULL DEFAULT 'NEW',
        "wa_opened_at" TIMESTAMP,
        "contacted_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_leads" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_leads_assigned_by" CHECK ("assigned_by" IN ('NEAREST','ROUND_ROBIN','FALLBACK_ADMIN')),
        CONSTRAINT "CHK_leads_status" CHECK ("status" IN ('NEW','CONTACTED','SOLD','LOST','EXPIRED'))
      )`
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_leads_code" ON "leads" ("code")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_leads_reseller_status" ON "leads" ("reseller_id", "status")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_leads_customer_id" ON "leads" ("customer_id")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_leads_created_at" ON "leads" ("created_at")`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_leads_customer_model_created" ON "leads" ("customer_id", "product_model_id", "created_at")`
    )
    await queryRunner.query(
      `ALTER TABLE "leads" ADD CONSTRAINT "FK_leads_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "leads" ADD CONSTRAINT "FK_leads_product_model" FOREIGN KEY ("product_model_id") REFERENCES "product_models"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "leads" ADD CONSTRAINT "FK_leads_reseller" FOREIGN KEY ("reseller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "leads"`)
  }
}
