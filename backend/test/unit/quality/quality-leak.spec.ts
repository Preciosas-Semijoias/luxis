import { readFileSync } from 'fs'
import { join } from 'path'

/**
 * Nenhuma rota fora de /quality (revendedora, venda, romaneio, devolução,
 * estoque, catálogo público...) pode devolver dado de ocorrência. Usa o
 * contrato OpenAPI gerado (backend/openapi.json, mantido fresco por
 * `npm run api:check`): percorre todo schema alcançável a partir das respostas
 * de cada operação fora de /quality.
 */
type Json = Record<string, unknown>
const spec = JSON.parse(
  readFileSync(join(__dirname, '../../../openapi.json'), 'utf8')
) as {
  paths: Record<string, Record<string, Json>>
  components: { schemas: Record<string, Json> }
}

const FORBIDDEN_KEYS = [
  'rebathCost',
  'refundAmount',
  'supplierCost',
  'daysAtSupplier',
  'exchangeProductId',
  'occurrenceIds',
  'occurrenceId',
  'overdueCount',
  'averageDaysToResolve'
]
const FORBIDDEN_SCHEMAS = /Quality|SupplierDispatch|Occurrence/

const refName = (ref: string) => ref.split('/').pop() as string

/** Coleta nomes de schemas e chaves de propriedades alcançáveis de um nó. */
function walk(node: unknown, schemas: Set<string>, keys: Set<string>): void {
  if (Array.isArray(node)) {
    for (const n of node) walk(n, schemas, keys)
    return
  }
  if (node === null || typeof node !== 'object') return
  const obj = node as Json
  if (typeof obj.$ref === 'string') {
    const name = refName(obj.$ref)
    if (!schemas.has(name)) {
      schemas.add(name)
      walk(spec.components.schemas[name], schemas, keys)
    }
    return
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'properties' && v && typeof v === 'object') {
      for (const prop of Object.keys(v as Json)) keys.add(prop)
    }
    walk(v, schemas, keys)
  }
}

// A abertura em lote de "fora do combinado" (admin e assistente, ManageQualityPolicy)
// devolve ocorrências por definição; as demais rotas fora de /quality seguem limpas.
const STAFF_OCCURRENCE_ROUTE =
  /^\/specs\/batches\/\{batchId\}\/items\/\{modelId\}\/occurrences$/
const outsideQuality = Object.entries(spec.paths).filter(
  ([path]) => !path.startsWith('/quality') && !STAFF_OCCURRENCE_ROUTE.test(path)
)

describe('Vazamento de dados de qualidade fora do módulo', () => {
  it('há rotas fora de /quality para conferir (revendedora, catálogo, etc.)', () => {
    expect(outsideQuality.length).toBeGreaterThan(50)
    const paths = outsideQuality.map(([p]) => p)
    expect(paths.some((p) => p.includes('public/v1/catalog'))).toBe(true)
    expect(paths.some((p) => p.includes('shipments'))).toBe(true)
    expect(paths.some((p) => p.includes('returns'))).toBe(true)
    expect(paths.some((p) => p.includes('sales'))).toBe(true)
    expect(Object.keys(spec.paths).some((p) => p.startsWith('/quality'))).toBe(
      true
    )
  })

  it('nenhuma resposta fora de /quality alcança schema ou campo de ocorrência', () => {
    const offenders: string[] = []
    for (const [path, ops] of outsideQuality) {
      for (const [method, op] of Object.entries(ops)) {
        const schemas = new Set<string>()
        const keys = new Set<string>()
        walk((op as Json).responses, schemas, keys)
        const badSchemas = [...schemas].filter((s) => FORBIDDEN_SCHEMAS.test(s))
        const badKeys = FORBIDDEN_KEYS.filter((k) => keys.has(k))
        if (badSchemas.length || badKeys.length) {
          offenders.push(
            `${method.toUpperCase()} ${path}: ${[...badSchemas, ...badKeys].join(', ')}`
          )
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('detector funciona: as rotas de /quality alcançam esses campos', () => {
    const keys = new Set<string>()
    const schemas = new Set<string>()
    for (const [path, ops] of Object.entries(spec.paths)) {
      if (!path.startsWith('/quality')) continue
      for (const op of Object.values(ops))
        walk((op as Json).responses, schemas, keys)
    }
    expect(keys.has('rebathCost')).toBe(true)
    expect(keys.has('supplierCost')).toBe(true)
    expect([...schemas].some((s) => FORBIDDEN_SCHEMAS.test(s))).toBe(true)
  })
})
