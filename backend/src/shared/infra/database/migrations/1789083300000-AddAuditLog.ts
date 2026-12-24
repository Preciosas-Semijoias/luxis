import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Histórico de ações: tabela só de inclusão e um gatilho por tabela de negócio.
 * Quem age chega pelas variáveis de sessão `preciosas.*` (ver audit-connection).
 */
export class AddAuditLog1789083300000 implements MigrationInterface {
  name = 'AddAuditLog1789083300000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
        "occurred_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "kind" character varying(10) NOT NULL CHECK ("kind" IN ('CHANGE','ACCESS')),
        "action" text,
        "actor_type" character varying(10) NOT NULL,
        "actor_id" uuid,
        "actor_name" text,
        "actor_role" text,
        "ip" text,
        "request_id" uuid,
        "entity" text,
        "entity_id" text,
        "before" jsonb,
        "after" jsonb
      )`)
    for (const [name, columns] of [
      ['occurred', '"occurred_at" DESC'],
      ['request', '"request_id"'],
      ['actor', '"actor_id", "occurred_at"'],
      ['entity', '"entity", "entity_id"']
    ]) {
      await queryRunner.query(
        `CREATE INDEX "IDX_audit_log_${name}" ON "audit_log" (${columns})`
      )
    }

    // Variável ausente ou malformada vira nulo: o histórico nunca derruba a escrita.
    await queryRunner.query(`
      CREATE FUNCTION preciosas_uuid(value text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
        SELECT CASE WHEN value ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
                    THEN value::uuid END
      $$`)

    // Argumentos: colunas omitidas, colunas mascaradas, colunas da chave.
    await queryRunner.query(`
      CREATE FUNCTION preciosas_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        omitted text[] := string_to_array(TG_ARGV[0], ',');
        masked text[] := string_to_array(TG_ARGV[1], ',');
        key_columns text[] := string_to_array(TG_ARGV[2], ',');
        old_row jsonb;
        new_row jsonb;
        old_changed jsonb;
        new_changed jsonb;
        row_id text;
        col text;
      BEGIN
        IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(OLD) - omitted; END IF;
        IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(NEW) - omitted; END IF;

        SELECT string_agg(coalesce(new_row, old_row) ->> k.name, ':' ORDER BY k.position)
          INTO row_id
          FROM unnest(key_columns) WITH ORDINALITY AS k(name, position);

        IF TG_OP = 'UPDATE' THEN
          SELECT jsonb_object_agg(n.key, old_row -> n.key), jsonb_object_agg(n.key, n.value)
            INTO old_changed, new_changed
            FROM jsonb_each(new_row) AS n
           WHERE old_row -> n.key IS DISTINCT FROM n.value;
          IF new_changed IS NULL THEN RETURN NULL; END IF;
          old_row := old_changed;
          new_row := new_changed;
        END IF;

        FOREACH col IN ARRAY masked LOOP
          IF old_row ->> col IS NOT NULL THEN
            old_row := jsonb_set(old_row, ARRAY[col], '"***"');
          END IF;
          IF new_row ->> col IS NOT NULL THEN
            new_row := jsonb_set(new_row, ARRAY[col], '"***"');
          END IF;
        END LOOP;

        INSERT INTO public.audit_log
          (kind, action, actor_type, actor_id, actor_name, actor_role, ip,
           request_id, entity, entity_id, "before", "after")
        VALUES
          ('CHANGE',
           nullif(current_setting('preciosas.action', true), ''),
           coalesce(nullif(current_setting('preciosas.actor_type', true), ''), 'SYSTEM'),
           preciosas_uuid(current_setting('preciosas.actor_id', true)),
           nullif(current_setting('preciosas.actor_name', true), ''),
           nullif(current_setting('preciosas.actor_role', true), ''),
           nullif(current_setting('preciosas.ip', true), ''),
           preciosas_uuid(current_setting('preciosas.request_id', true)),
           TG_TABLE_NAME, row_id, old_row, new_row);
        RETURN NULL;
      END $$`)

    // Migrações que criam tabela chamam esta função.
    await queryRunner.query(`
      CREATE FUNCTION preciosas_audit_table(target regclass) RETURNS void LANGUAGE plpgsql AS $$
      DECLARE
        omitted text := 'password_hash,token,token_version,catalog_code,cpf_hash,cpf_cipher,'
          || 'cpf_mask,cognito_sub,updated_at,units_consumed,uses_consumed,last_order_at';
        masked text := '';
        key_columns text;
      BEGIN
        IF (SELECT relname FROM pg_class WHERE oid = target) = 'customers' THEN
          masked := 'name,phone,email,cep,lat,lng';
        ELSIF (SELECT relname FROM pg_class WHERE oid = target) = 'users' THEN
          -- da equipe fica quem é e o contato; a casa dela, não
          masked := 'residence,lat,lng';
        END IF;
        SELECT string_agg(a.attname, ',' ORDER BY array_position(i.indkey::int2[], a.attnum))
          INTO key_columns
          FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
         WHERE i.indrelid = target AND i.indisprimary;
        EXECUTE format(
          'CREATE TRIGGER preciosas_audit AFTER INSERT OR UPDATE OR DELETE ON %s '
          'FOR EACH ROW EXECUTE FUNCTION preciosas_audit(%L, %L, %L)',
          target, omitted, masked, coalesce(key_columns, 'id'));
      END $$`)

    await queryRunner.query(`
      SELECT preciosas_audit_table(c.oid::regclass)
        FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
         AND c.relname NOT IN ('audit_log','migrations','anonymous_favorites','customer_favorites')`)

    await queryRunner.query(`
      CREATE FUNCTION preciosas_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD.occurred_at < now() - interval '12 months' THEN
          RETURN OLD;
        END IF;
        RAISE EXCEPTION 'audit_log é só inclusão';
      END $$`)
    await queryRunner.query(
      `CREATE TRIGGER preciosas_append_only BEFORE UPDATE OR DELETE ON "audit_log" FOR EACH ROW EXECUTE FUNCTION preciosas_audit_append_only()`
    )
    await queryRunner.query(
      `CREATE TRIGGER preciosas_no_truncate BEFORE TRUNCATE ON "audit_log" FOR EACH STATEMENT EXECUTE FUNCTION preciosas_audit_append_only()`
    )

    // Retenção: a aplicação não tem DELETE na tabela, só este caminho.
    await queryRunner.query(`
      CREATE FUNCTION preciosas_purge_audit_log() RETURNS integer
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
      DECLARE removed integer;
      BEGIN
        DELETE FROM public.audit_log WHERE occurred_at < now() - interval '12 months';
        GET DIAGNOSTICS removed = ROW_COUNT;
        RETURN removed;
      END $$`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ DECLARE t record;
      BEGIN
        FOR t IN SELECT tgrelid::regclass AS name FROM pg_trigger WHERE tgname = 'preciosas_audit' LOOP
          EXECUTE format('DROP TRIGGER preciosas_audit ON %s', t.name);
        END LOOP;
      END $$`)
    await queryRunner.query(`DROP TABLE "audit_log"`)
    for (const fn of [
      'preciosas_purge_audit_log()',
      'preciosas_audit_append_only()',
      'preciosas_audit_table(regclass)',
      'preciosas_audit()',
      'preciosas_uuid(text)'
    ]) {
      await queryRunner.query(`DROP FUNCTION ${fn}`)
    }
  }
}
