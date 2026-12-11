/**
 * Simulação de lentidão do backend em desenvolvimento.
 *
 * - DEV_API_LATENCY_MS: atraso fixo em toda chamada ao backend (ex.: 800 para
 *   imitar 4G ruim).
 * - "Servidor dormindo": POST /api/dev/cold-start arma um atraso único (padrão
 *   25 s) na próxima chamada, como o Render gratuito acordando.
 *
 * Nunca atua em produção. O estado fica em globalThis porque cada route
 * handler do Next é um módulo separado.
 */

type DevLatencyState = { coldStartUntil: number; coldStartMs: number }

const globalState = globalThis as unknown as {
  __preciosasDevLatency?: DevLatencyState
}

function state(): DevLatencyState {
  globalState.__preciosasDevLatency ??= { coldStartUntil: 0, coldStartMs: 0 }
  return globalState.__preciosasDevLatency
}

export const isDevToolsEnabled = () => process.env.NODE_ENV !== 'production'

export function armColdStart(ms: number) {
  const s = state()
  s.coldStartMs = ms
  // Vale para a próxima chamada feita no próximo minuto
  s.coldStartUntil = Date.now() + 60_000
}

export async function applyDevLatency() {
  if (!isDevToolsEnabled()) return
  const s = state()
  let delay = Number(process.env.DEV_API_LATENCY_MS ?? 0) || 0
  if (s.coldStartUntil > Date.now()) {
    delay += s.coldStartMs
    s.coldStartUntil = 0
  }
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
}
