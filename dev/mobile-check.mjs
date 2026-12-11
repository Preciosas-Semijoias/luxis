// Verificação mobile: abre as telas principais em 390x844 (iPhone) com cada
// perfil e aponta problemas que atrapalham no celular:
//   - rolagem horizontal da página
//   - alvos de toque com menos de 40 px de altura
//   - campos com fonte < 16 px (o iPhone dá zoom ao tocar)
//   - erros no console
//   - texto quebrado (NaN, undefined, Invalid Date...) = API e tela em desacordo
// Salva capturas em dev/.mobile-report/<perfil>/.
//
// Cenário `site` (sem login, contra o site público; alvos de toque >= 44 px):
//   páginas institucionais + catálogo + a primeira peça (slug lido do
//   /sitemap.xml), além de: menu gaveta abre/fecha, imagens sem alt, <h1>
//   único e lang="pt-BR". Capturas em dev/.mobile-report/site/.
//
// Uso: npm run dev:mobile-check            (ambiente de dev rodando)
//      APP_URL=http://192.168.0.10:3001 npm run dev:mobile-check
//      ONLY=site SITE_URL=http://localhost:3002 npm run dev:mobile-check
//        (só o site; não exige o admin no ar. ONLY aceita lista: site,admin)
//      CHROME_PATH=/caminho/do/chrome npm run dev:mobile-check
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const APP_URL = (process.env.APP_URL ?? 'http://localhost:3001').replace(
  /\/+$/,
  ''
)
const SITE_URL = (process.env.SITE_URL ?? 'http://localhost:3002').replace(
  /\/+$/,
  ''
)
const ONLY = (process.env.ONLY ?? '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean)
const PASSWORD = process.env.DEV_PASSWORD ?? 'Preciosas@2026dev'
const OUT = join(import.meta.dirname, '.mobile-report')

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean)
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p))
if (!executablePath) {
  console.error('Chrome não encontrado. Defina CHROME_PATH.')
  process.exit(1)
}

const SITE_PAGES = [
  '/',
  '/sobre',
  '/contato',
  '/seja-revendedora',
  '/politica-de-privacidade',
  '/termos',
  '/catalogo',
  '/conta/entrar',
  '/conta/criar',
  '/conta/recuperar'
]

const SCENARIOS = [
  {
    name: 'revendedora',
    email: 'marina@preciosas.dev',
    login: '/pt/login',
    pages: [
      '/pt/my-space',
      '/pt/my-space/inventory',
      '/pt/my-space/sales',
      '/pt/my-space/sales/create',
      '/pt/my-space/customers',
      '/pt/my-space/returns',
      '/pt/my-space/transfers',
      '/pt/my-space/shipments',
      '/pt/my-space/help'
    ]
  },
  {
    name: 'admin',
    email: 'admin@preciosas.dev',
    login: '/pt/admin-login',
    pages: [
      '/pt/home',
      '/pt/home/products',
      '/pt/home/batches',
      '/pt/home/shipments',
      '/pt/home/sales',
      '/pt/home/users',
      '/pt/home/models',
      '/pt/home/suppliers',
      '/pt/home/returns',
      '/pt/home/transfers',
      '/pt/home/catalog',
      '/pt/home/quality',
      '/pt/home/leads',
      '/pt/home/customers',
      '/pt/home/site-settings',
      '/pt/home/help'
    ]
  }
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function audit(page, { minTarget = 40, site = false } = {}) {
  return await page.evaluate(
    ({ minTarget, site }) => {
      const visible = (el) => {
        const b = el.getBoundingClientRect()
        const st = getComputedStyle(el)
        return (
          b.width > 0 &&
          b.height > 0 &&
          st.visibility !== 'hidden' &&
          st.display !== 'none'
        )
      }
      const label = (el) =>
        (
          el.innerText ||
          el.getAttribute('aria-label') ||
          el.getAttribute('name') ||
          el.tagName
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 30)
      // Links dentro de texto corrido e breadcrumbs não contam como alvo principal
      const smallTargets = [
        ...document.querySelectorAll(
          'button, [role=button], input:not([type=hidden]), select, a.inline-flex, a'
        )
      ]
        .filter(visible)
        // visualmente ocultos (sr-only, ex.: "pular para o conteúdo") não são alvo
        .filter((el) => el.getBoundingClientRect().height > 1)
        .filter((el) => !el.closest('nav[aria-label=breadcrumb]'))
        // Links em texto corrido (display inline) estão isentos (WCAG 2.5.8);
        // no admin só entram os links marcados como botão (a.inline-flex)
        .filter(
          (el) =>
            el.tagName !== 'A' ||
            (getComputedStyle(el).display !== 'inline' &&
              (site || el.matches('.inline-flex')))
        )
        // inputs nativos escondidos (Radix) não são alvo de toque
        .filter((el) => el.getAttribute('aria-hidden') !== 'true')
        .filter((el) => {
          // Controle dentro de <label>: tocar em qualquer ponto do rótulo o aciona,
          // então vale a altura do rótulo (ex.: interruptor "Controles de edição").
          const area = el.closest('label') ?? el
          const h = area.getBoundingClientRect().height
          // checkbox/radio têm área de toque expandida por ::after (+24px)
          const role = el.getAttribute('role')
          return role === 'checkbox' || role === 'radio'
            ? h + 24 < minTarget
            : h < minTarget
        })
        .map(
          (el) =>
            `${label(el)} (${Math.round(el.getBoundingClientRect().height)}px)`
        )
      const zoomInputs = [...document.querySelectorAll('input, textarea')]
        .filter(visible)
        .filter(
          (el) =>
            el.getAttribute('aria-hidden') !== 'true' &&
            !['checkbox', 'radio'].includes(el.type)
        )
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
        .map(label)
      // Sinais de dado mal lido (formato da API diferente do esperado pela tela)
      const brokenText = [
        ...new Set(
          (
            document.body.innerText.match(
              /[^\n]{0,25}(NaN|undefined|Invalid Date|\[object Object\]|null)[^\n]{0,15}/g
            ) ?? []
          ).map((t) => t.trim())
        )
      ]
      const extra = site
        ? {
            imagesNoAlt: [...document.images]
              .filter((img) => !img.hasAttribute('alt'))
              .map((img) => (img.currentSrc || img.src).slice(-50)),
            h1Count: document.querySelectorAll('h1').length,
            lang: document.documentElement.getAttribute('lang')
          }
        : {}
      return {
        ...extra,
        brokenText,
        horizontalOverflow:
          document.documentElement.scrollWidth - window.innerWidth,
        smallTargets: [...new Set(smallTargets)],
        zoomInputs: [...new Set(zoomInputs)]
      }
    },
    { minTarget, site }
  )
}

// Menu gaveta do site: o botão com aria-expanded abre o diálogo e fecha de novo.
async function checkDrawer(page) {
  const btn = await page.$('button[aria-controls][aria-expanded]')
  if (!btn) return 'botão do menu (aria-expanded) não encontrado'
  const state = () =>
    page.evaluate(() => {
      const b = document.querySelector('button[aria-controls][aria-expanded]')
      const d = document.getElementById(b.getAttribute('aria-controls'))
      const r = d.getBoundingClientRect()
      return {
        expanded: b.getAttribute('aria-expanded') === 'true',
        visible: !d.hidden && r.width > 0 && r.height > 0
      }
    })
  const before = await state()
  if (before.expanded || before.visible) return 'gaveta já nasce aberta'
  await btn.tap()
  await sleep(300)
  const opened = await state()
  if (!opened.expanded || !opened.visible) return 'gaveta não abriu ao tocar'
  await page.screenshot({ path: join(OUT, 'site', 'menu-aberto.png') })
  await btn.tap()
  await sleep(300)
  const closed = await state()
  if (closed.expanded || closed.visible) return 'gaveta não fechou ao tocar'
  // Esc também fecha
  await btn.tap()
  await sleep(200)
  await page.keyboard.press('Escape')
  await sleep(300)
  if ((await state()).visible) return 'gaveta não fechou com Esc'
  return null
}

// Slug da primeira peça: do sitemap (só o caminho; a base do sitemap é a URL pública)
async function firstProductPath() {
  const xml = await (await fetch(`${SITE_URL}/sitemap.xml`)).text()
  const m = xml.match(/<loc>[^<]*?(\/catalogo\/[^<\/]+)<\/loc>/)
  return m ? m[1] : null
}

const browser = await puppeteer.launch({ executablePath, headless: true })
let problems = 0

// Site entra por padrão se estiver no ar; com ONLY=site é obrigatório.
const siteUp = await fetch(SITE_URL, { signal: AbortSignal.timeout(5000) })
  .then((r) => r.ok)
  .catch(() => false)
const wanted = (name) => (ONLY.length ? ONLY.includes(name) : true)
const runSite = wanted('site') && (siteUp || ONLY.includes('site'))
if (wanted('site') && !runSite)
  console.log(`(site fora do ar em ${SITE_URL}: cenário site ignorado)`)

const scenarios = [
  ...SCENARIOS,
  ...(runSite ? [{ name: 'site', site: true, pages: SITE_PAGES }] : [])
].filter((sc) => (ONLY.length ? ONLY.includes(sc.name) : true))
if (ONLY.length && scenarios.length === 0) {
  console.error(`ONLY=${ONLY.join(',')} não bate com nenhum cenário`)
  process.exit(1)
}

for (const scenario of scenarios) {
  const base = scenario.site ? SITE_URL : APP_URL
  const dir = join(OUT, scenario.name)
  await mkdir(dir, { recursive: true })
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true
  })
  await page.setUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  )
  const consoleErrors = []
  page.on('pageerror', (e) => consoleErrors.push(e.message))
  page.on(
    'console',
    (m) => m.type() === 'error' && consoleErrors.push(m.text())
  )
  // Mostra qual chamada falhou (o console só diz "404")
  page.on(
    'response',
    (r) =>
      r.status() >= 400 &&
      consoleErrors.push(
        `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`
      )
  )
  // Não abrir o tour nem o painel de dev nas capturas
  await page.evaluateOnNewDocument(() => {
    for (const role of ['ADMIN', 'ASSISTANT', 'RESELLER']) {
      localStorage.setItem(`preciosas-onboarding-complete:${role}`, 'true')
    }
  })

  if (!scenario.site) {
    await page.goto(`${APP_URL}${scenario.login}`, {
      waitUntil: 'networkidle2'
    })
    await page.type('input[type=email]', scenario.email)
    await page.type('input[type=password]', PASSWORD)
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: 'networkidle2', timeout: 60_000 })
        .catch(() => {}),
      page.click('button[type=submit]')
    ])
  }

  console.log(
    `\n== ${scenario.name}${scenario.site ? ` (${SITE_URL}, sem login)` : ` (${scenario.email})`}`
  )
  const pages = [...scenario.pages]
  if (scenario.site) {
    const product = await firstProductPath().catch(() => null)
    if (product) pages.push(product)
    else {
      problems++
      console.log('✗ nenhuma peça no /sitemap.xml (catálogo vazio?)')
    }
  }
  for (const path of pages) {
    consoleErrors.length = 0
    await page.goto(`${base}${path}`, {
      waitUntil: 'networkidle2',
      timeout: 60_000
    })
    await sleep(800)
    const result = await audit(page, {
      minTarget: scenario.site ? 44 : 40,
      site: !!scenario.site
    })
    const file = `${
      path
        .replace(/^\/pt\//, '')
        .replace(/^\//, '')
        .replaceAll('/', '_') || 'home'
    }.png`
    await page.screenshot({ path: join(dir, file), fullPage: true })

    const issues = []
    if (scenario.site) {
      if (result.lang !== 'pt-BR')
        issues.push(`<html lang> é "${result.lang}", esperado "pt-BR"`)
      if (result.h1Count !== 1)
        issues.push(`${result.h1Count} elemento(s) <h1> (esperado 1)`)
      if (result.imagesNoAlt.length)
        issues.push(
          `imagem sem alt: ${result.imagesNoAlt.slice(0, 3).join(', ')}`
        )
      if (path === '/') {
        const drawer = await checkDrawer(page)
        if (drawer) issues.push(`menu: ${drawer}`)
      }
    }
    if (result.horizontalOverflow > 0)
      issues.push(`rolagem lateral de ${result.horizontalOverflow}px`)
    if (result.smallTargets.length)
      issues.push(
        `toque pequeno (< ${scenario.site ? 44 : 40}px): ${result.smallTargets.slice(0, 5).join(', ')}`
      )
    if (result.zoomInputs.length)
      issues.push(
        `fonte < 16px (zoom no iPhone): ${result.zoomInputs.join(', ')}`
      )
    if (result.brokenText.length)
      issues.push(
        `dado quebrado na tela: ${result.brokenText.slice(0, 4).join(' · ')}`
      )
    if (consoleErrors.length)
      issues.push(
        `erros no console: ${consoleErrors.slice(0, 2).join(' | ').slice(0, 200)}`
      )
    problems += issues.length
    console.log(
      `${issues.length ? '✗' : '✓'} ${path}${issues.map((i) => `\n    - ${i}`).join('')}`
    )
  }
  await context.close()
}

await browser.close()
console.log(`\nCapturas em ${OUT}`)
console.log(
  problems
    ? `${problems} problema(s) encontrado(s).`
    : 'Nenhum problema encontrado.'
)
process.exitCode = problems ? 1 : 0
