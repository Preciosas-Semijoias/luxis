// Só para as buscas do servidor (renderização): o segredo identifica o site ao
// backend, que dá a elas um teto maior que o de um visitante. Cabeçalho igual em
// todas as chamadas, para não fragmentar o cache de fetch do Next. Sem o prefixo
// NEXT_PUBLIC_, o valor nunca vai para o navegador.

// Cache de 60 s (ISR) e limite de espera: com o backend fora do ar o site
// continua renderizando (e o build não quebra nem trava).
export function serverFetchOptions(): RequestInit {
  const secret = process.env.SITE_PROXY_SECRET
  return {
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(5000),
    ...(secret && { headers: { 'x-preciosas-proxy-secret': secret } })
  } as RequestInit
}
