import type { AuditEntryDto } from '@/api/model'

type Translate = (
  key: string,
  values?: Record<string, string | number>
) => string

/** Tabelas que entram no histórico (chaves de `History.entities`). */
export const AUDIT_ENTITIES = [
  'products',
  'batches',
  'batch_item_specs',
  'sales',
  'sale_products',
  'shipments',
  'returns',
  'return_items',
  'return_contestations',
  'ownership_transfers',
  'transfer_items',
  'orders',
  'order_items',
  'order_applied_rules',
  'customers',
  'customer_portfolios',
  'customer_portfolio_customers',
  'inventories',
  'inventory_products',
  'users',
  'password_reset_requests',
  'product_models',
  'product_model_images',
  'product_model_merges',
  'product_model_slug_history',
  'model_supplier_specs',
  'categories',
  'suppliers',
  'supplier_dispatches',
  'supplier_dispatch_items',
  'quality_occurrences',
  'promotions',
  'promotion_targets',
  'cart_rules',
  'cart_rule_customers',
  'cart_rule_redemptions',
  'campaigns',
  'site_settings'
] as const

/** Rota da API → chave de `History.routes` (a ação em linguagem de pessoa). */
const ROUTES: Record<string, string> = {
  'PATCH /products/:id': 'productUpdate',
  'DELETE /products/:id': 'productDelete',
  'POST /batches': 'batchCreate',
  'DELETE /batches/:id': 'batchDelete',
  'POST /sales': 'saleCreate',
  'PATCH /sales/:id': 'saleUpdate',
  'PATCH /sales/:id/confirm': 'saleConfirm',
  'PATCH /sales/:id/status': 'saleStatus',
  'PATCH /sales/:id/installments/mark-paid': 'saleInstallment',
  'DELETE /sales/:id': 'saleDelete',
  'POST /shipments': 'shipmentCreate',
  'PATCH /shipments/:id': 'shipmentUpdate',
  'PATCH /shipments/:id/status': 'shipmentStatus',
  'DELETE /shipments/:id': 'shipmentDelete',
  'POST /returns': 'returnCreate',
  'PATCH /returns/:id/status': 'returnStatus',
  'PATCH /returns/:id/items': 'returnItems',
  'PATCH /returns/:id/cancel': 'returnCancel',
  'POST /returns/:id/contestations': 'contestationCreate',
  'PATCH /returns/contestations/:id/resolve': 'contestationResolve',
  'DELETE /returns/:id': 'returnDelete',
  'POST /ownership-transfers': 'transferCreate',
  'PATCH /ownership-transfers/:id/status': 'transferStatus',
  'PATCH /ownership-transfers/:id/items': 'transferItems',
  'PATCH /ownership-transfers/:id/cancel': 'transferCancel',
  'DELETE /ownership-transfers/:id': 'transferDelete',
  'POST /customers': 'customerCreate',
  'PATCH /customers/:id': 'customerUpdate',
  'DELETE /customers/:id/from/:fromResellerId': 'customerRemove',
  'POST /customers/:id/transfer': 'customerTransfer',
  'POST /users': 'userCreate',
  'POST /users/signup': 'userSignup',
  'PATCH /users/:id': 'userUpdate',
  'PATCH /users/:id/role': 'userRole',
  'PATCH /users/:id/status': 'userStatus',
  'PATCH /users/:id/disable': 'userDisable',
  'PATCH /users/:id/location': 'userLocation',
  'PATCH /users/me/orders-opt-in': 'ordersOptIn',
  'DELETE /users/:id': 'userDelete',
  'POST /categories': 'categoryCreate',
  'PATCH /categories/:id': 'categoryUpdate',
  'PATCH /categories/:id/status': 'categoryStatus',
  'DELETE /categories/:id': 'categoryDelete',
  'POST /suppliers': 'supplierCreate',
  'PATCH /suppliers/:id': 'supplierUpdate',
  'DELETE /suppliers/:id': 'supplierDelete',
  'POST /product-models': 'modelCreate',
  'PATCH /product-models/:id': 'modelUpdate',
  'PATCH /product-models/:id/publication': 'modelPublication',
  'PATCH /product-models/:id/featured': 'modelFeatured',
  'PATCH /product-models/:id/sort-order': 'modelOrder',
  'PUT /product-models/:id/images': 'modelImages',
  'PATCH /product-models/:id/slug': 'modelSlug',
  'DELETE /product-models/:id': 'modelDelete',
  'PATCH /orders/:id/status': 'orderStatus',
  'PATCH /orders/:id/items/:itemId/availability': 'orderAvailability',
  'POST /orders/:id/confirm': 'orderConfirm',
  'POST /public/v1/orders': 'orderPlaced',
  'PATCH /public/v1/me': 'profileUpdate',
  'DELETE /public/v1/me': 'profileDelete',
  'POST /promotions': 'promotionCreate',
  'PATCH /promotions/:id': 'promotionUpdate',
  'POST /promotions/:id/end': 'promotionEnd',
  'POST /cart-rules': 'cartRuleCreate',
  'PATCH /cart-rules/:id': 'cartRuleUpdate',
  'POST /cart-rules/:id/end': 'cartRuleEnd',
  'POST /campaigns': 'campaignCreate',
  'PATCH /campaigns/:id': 'campaignUpdate',
  'POST /campaigns/:id/archive': 'campaignArchive'
}

export function entityLabel(table: string, t: Translate): string {
  return (AUDIT_ENTITIES as readonly string[]).includes(table)
    ? t(`entities.${table}`)
    : table
}

const EVENT = /^(auth|customer|access)\./

/** O que foi feito, em linguagem de pessoa. Nunca devolve texto vazio. */
export function actionLabel(entry: AuditEntryDto, t: Translate): string {
  if (EVENT.test(entry.action)) {
    const event = t(`events.${entry.action.replace('.', '_')}`)
    const count = Number(entry.count ?? 0)
    return count > 1 ? t('repeated', { event, count }) : event
  }
  const known = ROUTES[entry.action]
  if (known) return t(`routes.${known}`)

  const first = entry.changes[0]?.entity
  if (!first) return entry.action || t('unknown')
  const entity = entityLabel(first, t)
  return entry.actorType === 'SYSTEM'
    ? t('automatic', { entity })
    : t('changed', { entity })
}
