// Verificação mobile: abre as telas principais em 390x844 (iPhone) com cada
// perfil e aponta problemas que atrapalham no celular:
//   - rolagem horizontal da página
//   - alvos de toque com menos de 40 px de altura
//   - campos com fonte < 16 px (o iPhone dá zoom ao tocar)
//   - erros no console
//   - texto quebrado (NaN, undefined, Invalid Date...) = API e tela em desacordo
// Salva capturas em dev/.mobile-report/<perfil>/.
//
// Uso: npm run dev:mobile-check            (ambiente de dev rodando)
//      APP_URL=http://192.168.0.10:3001 npm run dev:mobile-check
//      CHROME_PATH=/caminho/do/chrome npm run dev:mobile-check
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const APP_URL = (process.env.APP_URL ?? 'http://localhost:3001').replace(
  /\/+$/,
  ''
)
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
      '/pt/home/help'
    ]
  }
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function audit(page) {
  return await page.evaluate(() => {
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
        'button, [role=button], input:not([type=hidden]), select, a.inline-flex'
      )
    ]
      .filter(visible)
      .filter((el) => !el.closest('nav[aria-label=breadcrumb]'))
      // inputs nativos escondidos (Radix) não são alvo de toque
      .filter((el) => el.getAttribute('aria-hidden') !== 'true')
      .filter((el) => {
        const h = el.getBoundingClientRect().height
        // checkbox/radio têm área de toque expandida por ::after (+24px)
        const role = el.getAttribute('role')
        return role === 'checkbox' || role === 'radio' ? h + 24 < 40 : h < 40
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
    return {
      brokenText,
      horizontalOverflow:
        document.documentElement.scrollWidth - window.innerWidth,
      smallTargets: [...new Set(smallTargets)],
      zoomInputs: [...new Set(zoomInputs)]
    }
  })
}

const browser = await puppeteer.launch({ executablePath, headless: true })
let problems = 0

for (const scenario of SCENARIOS) {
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

  await page.goto(`${APP_URL}${scenario.login}`, { waitUntil: 'networkidle2' })
  await page.type('input[type=email]', scenario.email)
  await page.type('input[type=password]', PASSWORD)
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: 'networkidle2', timeout: 60_000 })
      .catch(() => {}),
    page.click('button[type=submit]')
  ])

  console.log(`\n== ${scenario.name} (${scenario.email})`)
  for (const path of scenario.pages) {
    consoleErrors.length = 0
    await page.goto(`${APP_URL}${path}`, {
      waitUntil: 'networkidle2',
      timeout: 60_000
    })
    await sleep(800)
    const result = await audit(page)
    const file = `${path.replace(/^\/pt\//, '').replaceAll('/', '_')}.png`
    await page.screenshot({ path: join(dir, file), fullPage: true })

    const issues = []
    if (result.horizontalOverflow > 0)
      issues.push(`rolagem lateral de ${result.horizontalOverflow}px`)
    if (result.smallTargets.length)
      issues.push(
        `toque pequeno: ${result.smallTargets.slice(0, 5).join(', ')}`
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
