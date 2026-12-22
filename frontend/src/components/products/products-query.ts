import type { DataTableServerQuery } from '@/components/data-table/data-table'
import type { GetProductsPageParams } from '@/api/model'
import { PRODUCT_STATUSES } from '@/lib/quality'

type Status = NonNullable<GetProductsPageParams['status']>[number]

const STATUSES: Status[] = [...PRODUCT_STATUSES]

/** id da coluna na tabela → campo aceito pelo `sort` da API. */
export const PRODUCT_SORT_MAP: Record<string, string> = {
  serial: 'serialNumber',
  tag: 'tag',
  status: 'status',
  cost: 'unitCost',
  price: 'salePrice',
  modelName: 'modelName',
  arrivalDate: 'arrivalDate'
}

const asList = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const list = value.map(String).filter(Boolean)
  return list.length ? list : undefined
}

/**
 * Traduz o estado da `DataTable` (modo servidor) nos parâmetros de
 * `GET /products/page`. Colunas sem equivalente no servidor são ignoradas.
 */
export function toProductsPageParams(
  query: DataTableServerQuery
): GetProductsPageParams {
  const params: GetProductsPageParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }

  const search = query.globalFilter?.trim()
  if (search) params.search = search.slice(0, 80)

  const sort = query.sorting.find((entry) => PRODUCT_SORT_MAP[entry.id])
  if (sort) {
    params.sort = `${PRODUCT_SORT_MAP[sort.id]}:${sort.desc ? 'desc' : 'asc'}`
  }

  const filter = (id: string) =>
    query.columnFilters.find((entry) => entry.id === id)?.value

  const viewStatus = STATUSES.find((status) => status === query.viewId)
  const columnStatus = asList(filter('status'))?.filter((status) =>
    STATUSES.includes(status as Status)
  ) as Status[] | undefined
  const status = viewStatus ? [viewStatus] : columnStatus
  if (status?.length) params.status = status

  const modelId = asList(filter('modelName'))
  if (modelId) params.modelId = modelId
  const categoryId = asList(filter('categoryName'))
  if (categoryId) params.categoryId = categoryId
  const supplierId = asList(filter('supplierName'))
  if (supplierId) params.supplierId = supplierId

  const price = filter('price') as [number?, number?] | undefined
  if (price?.[0] != null) params.minPrice = price[0]
  if (price?.[1] != null) params.maxPrice = price[1]

  const arrival = filter('arrivalDate') as
    | { from?: string; to?: string }
    | undefined
  if (arrival?.from) params.arrivedFrom = arrival.from
  if (arrival?.to) params.arrivedTo = arrival.to

  return params
}
