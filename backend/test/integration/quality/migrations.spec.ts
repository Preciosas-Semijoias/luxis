import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/migrations --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d(
  'Migrações de qualidade: índice, correção de itens e down (Postgres real)',
  () => {
    let ds: DataSource
    let drop: () => Promise<void>
    const user = randomUUID()

    beforeAll(async () => {
      ;({ ds, drop } = await createMigratedTempDb([ProductTypeOrmEntity]))
    })
    afterAll(async () => drop?.())

    const piece = async (status: string) => {
      const id = randomUUID()
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 10, 30, $5)`,
        [id, `SN-${id.slice(0, 8)}`, randomUUID(), randomUUID(), status]
      )
      return id
    }
    const statusOf = async (id: string) =>
      (await ds.query(`SELECT status FROM products WHERE id=$1`, [id]))[0]
        .status

    it('índice parcial em exchange_product_id existe e só cobre linhas com troca', async () => {
      const [row] = await ds.query(
        `SELECT indexdef FROM pg_indexes WHERE indexname='IDX_quality_occurrences_exchange_product_id'`
      )
      expect(row.indexdef).toMatch(/exchange_product_id/)
      expect(row.indexdef).toMatch(
        /WHERE \(?\(?exchange_product_id IS NOT NULL/
      )
    })

    it('a correção marca como conferido o item antigo de ocorrência já resolvida (e só ele)', async () => {
      await ds.undoLastMigration() // histórico de ações
      await ds.undoLastMigration() // link de catálogo
      await ds.undoLastMigration() // versão do token
      await ds.undoLastMigration() // siglas
      await ds.undoLastMigration() // altura da imagem da campanha
      await ds.undoLastMigration() // paletas de campanha
      await ds.undoLastMigration() // vínculo de campanhas
      await ds.undoLastMigration() // campanhas
      await ds.undoLastMigration() // histórico de slug
      await ds.undoLastMigration() // favoritos
      await ds.undoLastMigration() // foco por imagem
      await ds.undoLastMigration() // endurecimento das regras de carrinho
      await ds.undoLastMigration() // desconto confirmado
      await ds.undoLastMigration() // regras de carrinho
      await ds.undoLastMigration() // promoções
      await ds.undoLastMigration() // confirmação do pedido
      await ds.undoLastMigration() // vínculo venda-pedido
      await ds.undoLastMigration() // itens do pedido
      await ds.undoLastMigration() // leads → orders
      await ds.undoLastMigration() // conferred_at nulo (parte 2b)
      await ds.undoLastMigration() // OUT_OF_SPEC (sem down)
      await ds.undoLastMigration() // especificações (parte 2b)
      await ds.undoLastMigration() // índice + correção
      const supplier = randomUUID()
      await ds.query(
        `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'F', '11999999999')`,
        [supplier]
      )
      const dispatch = async () => {
        const id = randomUUID()
        await ds.query(
          `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by, sent_at)
         VALUES ($1, $2, 'CLOSED', $3, now())`,
          [id, supplier, user]
        )
        return id
      }
      const occurrence = async (status: string) => {
        const id = randomUUID()
        await ds.query(
          `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by, closed_at)
         VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', $3, $4, $5)`,
          [
            id,
            await piece(status === 'OPEN' ? 'AT_SUPPLIER' : 'IN_STOCK'),
            status,
            user,
            status === 'OPEN' ? null : new Date()
          ]
        )
        return id
      }
      const item = async (dispatchId: string, occurrenceId: string) => {
        const id = randomUUID()
        await ds.query(
          `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id, sent_at)
         VALUES ($1, $2, $3, now())`,
          [id, dispatchId, occurrenceId]
        )
        return id
      }
      const closedOcc = await occurrence('CLOSED')
      const openOcc = await occurrence('OPEN')
      const stale = await item(await dispatch(), closedOcc)
      const pending = await item(await dispatch(), openOcc)

      await ds.runMigrations()

      const returned = async (id: string) =>
        (
          await ds.query(
            `SELECT returned_at FROM supplier_dispatch_items WHERE id=$1`,
            [id]
          )
        )[0].returned_at
      expect(await returned(stale)).not.toBeNull()
      expect(await returned(pending)).toBeNull()
    })

    it('down da migração da parte 2 devolve QUARANTINE/AT_SUPPLIER/LOST a IN_STOCK antes de remover as tabelas', async () => {
      const ids = {
        q: await piece('QUARANTINE'),
        a: await piece('AT_SUPPLIER'),
        l: await piece('LOST'),
        sold: await piece('SOLD')
      }
      await ds.undoLastMigration() // histórico de ações
      await ds.undoLastMigration() // link de catálogo
      await ds.undoLastMigration() // versão do token
      await ds.undoLastMigration() // siglas
      await ds.undoLastMigration() // altura da imagem da campanha
      await ds.undoLastMigration() // paletas de campanha
      await ds.undoLastMigration() // vínculo de campanhas
      await ds.undoLastMigration() // campanhas
      await ds.undoLastMigration() // histórico de slug
      await ds.undoLastMigration() // favoritos
      await ds.undoLastMigration() // foco por imagem
      await ds.undoLastMigration() // endurecimento das regras de carrinho
      await ds.undoLastMigration() // desconto confirmado
      await ds.undoLastMigration() // regras de carrinho
      await ds.undoLastMigration() // promoções
      await ds.undoLastMigration() // confirmação do pedido
      await ds.undoLastMigration() // vínculo venda-pedido
      await ds.undoLastMigration() // itens do pedido
      await ds.undoLastMigration() // leads → orders
      await ds.undoLastMigration() // conferred_at nulo (parte 2b)
      await ds.undoLastMigration() // OUT_OF_SPEC (sem down)
      await ds.undoLastMigration() // especificações (parte 2b)
      await ds.undoLastMigration() // índice
      await ds.undoLastMigration() // CANCELLED (sem down)
      await ds.undoLastMigration() // CreateQualityOccurrences
      expect(await statusOf(ids.q)).toBe('IN_STOCK')
      expect(await statusOf(ids.a)).toBe('IN_STOCK')
      expect(await statusOf(ids.l)).toBe('IN_STOCK')
      expect(await statusOf(ids.sold)).toBe('SOLD') // o resto não muda
      const tables = await ds.query(
        `SELECT to_regclass('public.quality_occurrences') AS t`
      )
      expect(tables[0].t).toBeNull()
    })
  }
)
