// Lighthouse local do site público: perfil mobile padrão do Lighthouse
// (celular emulado, 4G lento simulado com throttling "simulate"), mesmas URLs do
// mobile-check. Imprime desempenho, acessibilidade, melhores práticas, SEO, LCP e
// CLS por página e sai com código 1 se algum limite for violado.
// Relatórios HTML e JSON em dev/.lighthouse-report/.
//
// Rode contra um build de PRODUÇÃO (`npm --prefix site run build && npm --prefix
// site run start`); Lighthouse sobre `next dev` não vale.
//
// Uso: npm run dev:lighthouse
//      SITE_URL=http://localhost:3112 npm run dev:lighthouse
//      LH_MIN_SCORE=90 LH_MAX_LCP_MS=2500 LH_MAX_CLS=0.1 (limites)
//      LH_RUNS=3 (mediana de N rodadas por página, padrão 1)
//      CHROME_PATH=/caminho/do/chrome
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launch } from 'chrome-launcher'
import lighthouse from 'lighthouse'

const SITE_URL = (process.env.SITE_URL ?? 'http://localhost:3002').replace(
  /\/+$/,
  ''
)
const MIN_SCORE = Number(process.env.LH_MIN_SCORE ?? 90)
const MAX_LCP_MS = Number(process.env.LH_MAX_LCP_MS ?? 2500)
const MAX_CLS = Number(process.env.LH_MAX_CLS ?? 0.1)
const RUNS = Math.max(1, Number(process.env.LH_RUNS ?? 1))
const OUT = join(import.meta.dirname, '.lighthouse-report')

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean)
const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p))
if (!chromePath) {
  console.error('Chrome não encontrado. Defina CHROME_PATH.')
  process.exit(1)
}

const PAGES = [
  '/',
  '/sobre',
  '/contato',
  '/seja-revendedora',
  '/politica-de-privacidade',
  '/termos',
  '/catalogo'
]

// Rascunho jurídico (H4): `noindex` proposital até a revisão (ver site/PLACEHOLDERS.md).
// Nelas a auditoria `is-crawlable` falha por desenho: não conta, desde que seja a
// ÚNICA falha de SEO; o score de SEO é recalculado sem ela.
const NOINDEX_PAGES = new Set(['/politica-de-privacidade', '/termos'])

// Primeira peça do catálogo, lida do sitemap (só o caminho).
async function firstProductPath() {
  const xml = await (await fetch(`${SITE_URL}/sitemap.xml`)).text()
  const m = xml.match(/<loc>[^<]*?(\/catalogo\/[^<\/]+)<\/loc>/)
  return m ? m[1] : null
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const CATS = ['performance', 'accessibility', 'best-practices', 'seo']

const product = await firstProductPath().catch(() => null)
if (!product) {
  console.error(
    `Nenhuma peça em ${SITE_URL}/sitemap.xml: site fora do ar ou catálogo vazio.`
  )
  process.exit(1)
}
const pages = [...PAGES, product]
await mkdir(OUT, { recursive: true })

const rows = []
let failures = 0
const chrome = await launch({
  chromePath,
  chromeFlags: ['--headless=new', '--no-sandbox']
})
try {
  for (const path of pages) {
    const runs = []
    for (let i = 0; i < RUNS; i++) {
      runs.push(
        await lighthouse(`${SITE_URL}${path}`, {
          port: chrome.port,
          logLevel: 'error',
          output: ['html', 'json'],
          onlyCategories: CATS,
          formFactor: 'mobile',
          screenEmulation: {
            mobile: true,
            width: 412,
            height: 823,
            deviceScaleFactor: 1.75,
            disabled: false
          }
          // throttlingMethod padrão: simulate (4G lento simulado do Lighthouse mobile)
        })
      )
    }
    // Relatório da rodada de desempenho mediano
    const sorted = [...runs].sort(
      (a, b) =>
        a.lhr.categories.performance.score - b.lhr.categories.performance.score
    )
    const pick = sorted[Math.floor(sorted.length / 2)]
    const name = path.replace(/^\//, '').replaceAll('/', '_') || 'home'
    await writeFile(join(OUT, `${name}.html`), pick.report[0])
    await writeFile(join(OUT, `${name}.json`), pick.report[1])

    const seoScore = (lhr) => {
      if (!NOINDEX_PAGES.has(path)) return lhr.categories.seo.score
      // média ponderada sem `is-crawlable` (como o Lighthouse calcula)
      const refs = lhr.categories.seo.auditRefs.filter(
        (a) => a.weight > 0 && a.id !== 'is-crawlable'
      )
      const total = refs.reduce((n, a) => n + a.weight, 0)
      return (
        refs.reduce((n, a) => n + a.weight * (lhr.audits[a.id].score ?? 1), 0) /
        total
      )
    }
    const score = (cat) =>
      Math.round(
        median(
          runs.map((r) =>
            cat === 'seo' ? seoScore(r.lhr) : r.lhr.categories[cat].score
          )
        ) * 100
      )
    const row = {
      path,
      performance: score('performance'),
      accessibility: score('accessibility'),
      bestPractices: score('best-practices'),
      seo: score('seo'),
      lcp: median(
        runs.map((r) => r.lhr.audits['largest-contentful-paint'].numericValue)
      ),
      cls: median(
        runs.map((r) => r.lhr.audits['cumulative-layout-shift'].numericValue)
      )
    }
    const problems = []
    for (const [label, v] of [
      ['desempenho', row.performance],
      ['acessibilidade', row.accessibility],
      ['melhores práticas', row.bestPractices],
      ['SEO', row.seo]
    ])
      if (v < MIN_SCORE) problems.push(`${label} ${v} < ${MIN_SCORE}`)
    if (row.lcp >= MAX_LCP_MS)
      problems.push(
        `LCP ${(row.lcp / 1000).toFixed(2)}s >= ${MAX_LCP_MS / 1000}s`
      )
    if (row.cls >= MAX_CLS)
      problems.push(`CLS ${row.cls.toFixed(3)} >= ${MAX_CLS}`)
    failures += problems.length
    row.problems = problems
    rows.push(row)
    console.log(
      `${problems.length ? '✗' : '✓'} ${path}  perf ${row.performance}  a11y ${row.accessibility}  bp ${row.bestPractices}  seo ${row.seo}  LCP ${(row.lcp / 1000).toFixed(2)}s  CLS ${row.cls.toFixed(3)}${problems.map((p) => `\n    - ${p}`).join('')}`
    )
  }
} finally {
  await chrome.kill()
}

await writeFile(join(OUT, 'resumo.json'), JSON.stringify(rows, null, 2))
console.log(`\nRelatórios em ${OUT}`)
console.log(
  failures
    ? `${failures} violação(ões) de meta (notas >= ${MIN_SCORE}, LCP < ${MAX_LCP_MS} ms, CLS < ${MAX_CLS}).`
    : 'Todas as metas atingidas.'
)
process.exitCode = failures ? 1 : 0
