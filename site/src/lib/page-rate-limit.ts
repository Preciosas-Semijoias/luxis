// Contador por IP em memória (o site roda em uma instância só), em janelas de um
// minuto. As buscas do servidor têm um teto compartilhado no backend: este
// limite impede que um visitante sozinho o consuma.
export const PAGE_LIMIT_PER_MINUTE = 300
const WINDOW_MS = 60_000
// Teto de memória: passando disso, a janela recomeça.
const MAX_TRACKED_IPS = 10_000

const hits = new Map<string, number>()
let windowStart = 0

// Segundos até poder tentar de novo, ou 0 se a requisição passa.
export function retryAfterSeconds(ip: string): number {
  const now = Date.now()
  if (now - windowStart >= WINDOW_MS || hits.size > MAX_TRACKED_IPS) {
    hits.clear()
    windowStart = now
  }
  const count = (hits.get(ip) ?? 0) + 1
  hits.set(ip, count)
  return count > PAGE_LIMIT_PER_MINUTE
    ? Math.ceil((windowStart + WINDOW_MS - now) / 1000)
    : 0
}
