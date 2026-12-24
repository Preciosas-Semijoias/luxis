// Carga do ensaio (dev/ensaio.sh): a loja percorrida página a página, com as fotos, e ao mesmo tempo as
// quatro listagens pesadas do painel, com 30 requisições simultâneas. Sai com 1 se algo não for 200.
const SITE = 'http://ensaio.test'
const PAINEL = 'http://app.ensaio.test'
const MIDIA = 'http://ensaio-apoio:4010'
const SIMULTANEAS = 30
const RODADAS = 30
const MAX_PAGINAS = 80
const LISTAGENS = ['/products/page', '/sales/page', '/batches/page', '/customers']

const contagem = {}
const tempos = {}
const erros = []
let otimizador = 0

async function pedir(grupo, url, opcoes) {
  const inicio = performance.now()
  let status
  let corpo = Buffer.alloc(0)
  let resposta
  try {
    resposta = await fetch(url, {
      signal: AbortSignal.timeout(120_000),
      ...opcoes
    })
    status = resposta.status
    corpo = Buffer.from(await resposta.arrayBuffer())
  } catch (erro) {
    status = erro.cause?.code ?? erro.name
  }
  contagem[grupo] ??= {}
  contagem[grupo][status] = (contagem[grupo][status] ?? 0) + 1
  tempos[grupo] ??= []
  tempos[grupo].push(performance.now() - inicio)
  if (status !== 200 && status !== 204) erros.push(`${status} ${url}`)
  return { resposta, corpo }
}

async function emParalelo(n, fila, tarefa) {
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (fila.length > 0) await tarefa(fila.shift())
    })
  )
}

async function painel() {
  // Pelo painel, como o navegador: painel -> Caddy (api.) -> backend.
  const { resposta } = await pedir('login', `${PAINEL}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: process.env.ENSAIO_EMAIL,
      password: process.env.ENSAIO_SENHA
    })
  })
  const cookie = resposta?.headers.getSetCookie()[0]?.split(';')[0]
  if (!cookie) throw new Error('login no painel falhou')
  const fila = Array.from({ length: RODADAS }, () => LISTAGENS).flat()
  await emParalelo(SIMULTANEAS, fila, async (caminho) => {
    const { corpo } = await pedir(
      `painel ${caminho}`,
      `${PAINEL}/api/backend${caminho}`,
      { headers: { cookie } }
    )
    if (corpo.length < 100) erros.push(`resposta vazia em ${caminho}`)
  })
}

async function loja() {
  const vistas = new Set(['/'])
  const recursos = new Set()
  let nivel = ['/']
  while (nivel.length > 0) {
    const proximas = []
    await emParalelo(6, nivel, async (caminho) => {
      const { corpo } = await pedir('loja: páginas', SITE + caminho)
      const html = corpo.toString().replaceAll('&amp;', '&')
      otimizador += html.split('/_next/image').length - 1
      for (const [, href] of html.matchAll(/<a[^>]+href="(\/[^"#]*)/g)) {
        if (vistas.size < MAX_PAGINAS && !vistas.has(href)) {
          vistas.add(href)
          proximas.push(href)
        }
      }
      // Fotos: todos os tamanhos anunciados, não só o que uma tela escolheria.
      for (const [, valor] of html.matchAll(/(?:src|srcset|srcSet)="([^"]+)"/g))
        for (const parte of valor.split(', '))
          recursos.add(new URL(parte.trim().split(' ')[0], SITE).href)
      for (const [, href] of html.matchAll(/<link[^>]+href="(\/_next[^"]+)"/g))
        recursos.add(SITE + href)
    })
    nivel = proximas
  }
  const fotos = [...recursos].filter((u) => u.startsWith(MIDIA))
  if (fotos.length === 0) erros.push('nenhuma foto encontrada na loja')
  const variantes = fotos.filter((u) => /-(thumb|medium)\.jpg$/.test(u))
  if (variantes.length === 0) erros.push('a loja não pediu nenhuma variante')
  await emParalelo(10, [...recursos], (url) =>
    pedir(url.startsWith(MIDIA) ? 'loja: fotos' : 'loja: arquivos', url)
  )
}

await pedir('saúde', 'http://api.ensaio.test/health')
await pedir('www', 'http://www.ensaio.test/')
const fim = await Promise.allSettled([painel(), loja()])
for (const f of fim) if (f.reason) erros.push(String(f.reason))

let total = 0
for (const [grupo, porStatus] of Object.entries(contagem)) {
  const t = tempos[grupo].sort((a, b) => a - b)
  total += t.length
  const p95 = t[Math.ceil(t.length * 0.95) - 1]
  console.log(
    `${grupo.padEnd(24)} ${String(t.length).padStart(4)}  ${JSON.stringify(porStatus)}  p95 ${Math.round(p95)} ms`
  )
}
console.log(`requisições: ${total}  com erro: ${erros.length}`)
console.log(`citações a /_next/image no HTML da loja: ${otimizador}`)
for (const e of erros.slice(0, 20)) console.log(`  ERRO ${e}`)
process.exit(erros.length > 0 || otimizador > 0 ? 1 : 0)
