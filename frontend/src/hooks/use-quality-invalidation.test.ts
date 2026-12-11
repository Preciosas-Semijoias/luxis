import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { invalidateQuality } from '@/hooks/use-quality'
import { queryKeys } from '@/lib/query-keys'

/** Cache com uma consulta "fresca" por chave; devolve as que ficaram invalidadas. */
async function invalidatedKeys(keys: (readonly unknown[])[]) {
  const client = new QueryClient()
  for (const key of keys) client.setQueryData(key, { ok: true })
  await invalidateQuality(client)
  return keys.filter((key) => client.getQueryState(key)?.isInvalidated)
}

describe('invalidateQuality: tudo que a mutação de qualidade mexe', () => {
  it('estoque, lotes, modelos (e preços), peças à venda e KPIs são recarregados', async () => {
    const expected = [
      queryKeys.quality.all(),
      [...queryKeys.quality.all(), 'occurrences', {}],
      queryKeys.products.all(),
      queryKeys.products.available(),
      queryKeys.inventory.all(),
      queryKeys.batches.all(),
      queryKeys.productModels.all(),
      queryKeys.productModels.prices(),
      queryKeys.sales.availableProducts(),
      queryKeys.kpis.admin.totalInStockProducts(),
      queryKeys.kpis.admin.productsInStock(),
      queryKeys.kpis.admin.totalProductsInStockForMoreThan(60),
      queryKeys.kpis.mySpace.currentInventory({})
    ]
    expect(await invalidatedKeys(expected)).toEqual(expected)
  })

  it('não derruba o que não tem a ver (clientes, fornecedores)', async () => {
    const untouched = [queryKeys.customers.all(), queryKeys.suppliers.all()]
    expect(await invalidatedKeys(untouched)).toEqual([])
  })
})
