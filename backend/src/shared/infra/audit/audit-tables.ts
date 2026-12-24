/**
 * Tabelas fora do histórico. Toda tabela nova ou entra aqui, ou a migração dela
 * chama `SELECT preciosas_audit_table('<tabela>')` (um teste cobra uma das duas).
 */
export const UNAUDITED_TABLES = [
  'audit_log',
  'migrations',
  'anonymous_favorites',
  'customer_favorites'
]
