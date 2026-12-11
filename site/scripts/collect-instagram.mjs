#!/usr/bin/env node
// Coleta da identidade publica do Instagram da marca (uso autorizado pelas donas) e otimizacao de imagens.
//
// Regras duras (R5): so o HTML publico, sem login, sem API privada, sem cookies; no maximo 10 requisicoes
// no total, com 2 s entre elas. Se algo exigir login, o script para e registra.
//
// Uso:
//   node site/scripts/collect-instagram.mjs                    coleta online (avatar + posts, se o HTML publico os trouxer)
//   node site/scripts/collect-instagram.mjs --from-dir <pasta> otimiza imagens locais para public/brand/posts/
//   node site/scripts/collect-instagram.mjs --placeholders     so regenera os placeholders (sem rede)
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pickPalette, parseProfileHtml, toHex } from './lib/instagram.mjs'

const PERFIL = 'https://www.instagram.com/preciosastt_semijoias/'
const UA = 'Mozilla/5.0'
const MAX_REQUISICOES = 10
const INTERVALO_MS = 2000
const MAX_POSTS = 40
const LADO_MAX = 1600
const LIMITE_BYTES = 300 * 1024
const HOJE = new Date().toISOString().slice(0, 10)

const raiz = resolve(fileURLToPath(new URL('..', import.meta.url)))
const brandDir = join(raiz, 'public', 'brand')
const postsDir = join(brandDir, 'posts')
const placeholdersDir = join(brandDir, 'placeholders')

let requisicoes = 0
let ultima = 0

/** GET com cabecalho minimo, respeitando o teto de requisicoes e o intervalo de 2 s. */
async function pega(url) {
  if (requisicoes >= MAX_REQUISICOES)
    throw new Error(`teto de ${MAX_REQUISICOES} requisicoes atingido`)
  const espera = ultima + INTERVALO_MS - Date.now()
  if (espera > 0) await new Promise((r) => setTimeout(r, espera))
  requisicoes += 1
  ultima = Date.now()
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    redirect: 'follow'
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url.split('?')[0]}`)
  const final = new URL(res.url)
  if (/\/accounts\/login/.test(final.pathname))
    throw new Error('a pagina exige login: parando (R5)')
  return res
}

/** Converte para WebP com lado maior <= 1600 px, reduzindo a qualidade ate caber em 300 KB. */
async function otimiza(entrada, destino) {
  let qualidade = 82
  let lado = LADO_MAX
  for (;;) {
    const buf = await sharp(entrada)
      .rotate()
      .resize({
        width: lado,
        height: lado,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: qualidade })
      .toBuffer()
    if (buf.length <= LIMITE_BYTES || (qualidade <= 40 && lado <= 600)) {
      await writeFile(destino, buf)
      const meta = await sharp(buf).metadata()
      return { bytes: buf.length, width: meta.width, height: meta.height }
    }
    if (qualidade > 40) qualidade -= 10
    else lado = Math.round(lado * 0.8)
  }
}

async function lerManifesto() {
  try {
    return JSON.parse(await readFile(join(brandDir, 'manifest.json'), 'utf8'))
  } catch {
    return { generatedAt: HOJE, profile: PERFIL, files: [] }
  }
}

async function gravaManifesto(m) {
  m.generatedAt = HOJE
  await writeFile(
    join(brandDir, 'manifest.json'),
    `${JSON.stringify(m, null, 2)}\n`
  )
}

function registra(m, arquivo, origem, dados) {
  m.files = m.files.filter((f) => f.file !== arquivo)
  m.files.push({ file: arquivo, source: origem, date: HOJE, ...dados })
}

/** Placeholders neutros: gradientes suaves na paleta, sem texto. */
async function geraPlaceholders(paleta, m) {
  await mkdir(placeholdersDir, { recursive: true })
  const pares = [
    [paleta.secondary, paleta.background],
    [paleta.background, paleta.secondary],
    [paleta.secondary, paleta.accent],
    [paleta.primary, paleta.secondary],
    [paleta.accent, paleta.background],
    [paleta.background, paleta.primary]
  ]
  for (const [i, [a, b]] of pares.entries()) {
    const angulo = [0, 45, 90, 135, 180, 225][i]
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200"><defs><linearGradient id="g" gradientTransform="rotate(${angulo} .5 .5)"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1200" height="1200" fill="url(#g)"/></svg>`
    const nome = `placeholder-${String(i + 1).padStart(2, '0')}.webp`
    const destino = join(placeholdersDir, nome)
    const info = await otimiza(Buffer.from(svg), destino)
    registra(
      m,
      `placeholders/${nome}`,
      'gerado localmente (gradiente na paleta, sem texto)',
      info
    )
  }
}

/** Cor dominante entre os pixels com cor (ignora fundo claro/cinza do avatar) e a paleta derivada. */
async function paletaDoAvatar(arquivo) {
  const { data, info } = await sharp(arquivo)
    .flatten({ background: '#ffffff' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let i = 0; i < data.length; i += info.channels) {
    const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]]
    const max = Math.max(pr, pg, pb)
    const min = Math.min(pr, pg, pb)
    if (max - min < 40) continue // quase cinza/branco: fundo
    r += pr
    g += pg
    b += pb
    n += 1
  }
  const dominant =
    n > 0
      ? { r: r / n, g: g / n, b: b / n }
      : (await sharp(arquivo).stats()).dominant
  return { dominant, palette: pickPalette(dominant) }
}

async function modoDir(pasta, m) {
  await mkdir(postsDir, { recursive: true })
  const nomes = (await readdir(pasta))
    .filter((n) => /\.(jpe?g|png|webp|heic|avif)$/i.test(n))
    .sort()
  if (nomes.length === 0) throw new Error(`nenhuma imagem em ${pasta}`)
  let n = 0
  for (const nome of nomes.slice(0, MAX_POSTS)) {
    n += 1
    const saida = `post-${String(n).padStart(2, '0')}.webp`
    const info = await otimiza(
      await readFile(join(pasta, nome)),
      join(postsDir, saida)
    )
    registra(
      m,
      `posts/${saida}`,
      `arquivo local fornecido pelas donas: ${basename(nome, extname(nome))} (${HOJE})`,
      info
    )
  }
  console.log(`${n} imagem(ns) otimizada(s) em public/brand/posts/`)
}

async function modoOnline(m) {
  console.log(`GET ${PERFIL}`)
  const html = await (await pega(PERFIL)).text()
  const perfil = parseProfileHtml(html, MAX_POSTS)
  console.log('perfil publico:', {
    ...perfil,
    postImages: perfil.postImages.length
  })
  m.profile = {
    url: PERFIL,
    name: perfil.name,
    handle: perfil.handle,
    bio: perfil.bio,
    followers: perfil.followers,
    posts: perfil.posts
  }

  await mkdir(postsDir, { recursive: true })
  if (perfil.avatarUrl) {
    const buf = Buffer.from(await (await pega(perfil.avatarUrl)).arrayBuffer())
    const info = await otimiza(buf, join(brandDir, 'avatar.webp'))
    // Origem sem a query (tokens de CDN nao interessam e expiram).
    registra(
      m,
      'avatar.webp',
      `${perfil.avatarUrl.split('?')[0]} (og:image de ${PERFIL})`,
      info
    )
    const { dominant, palette } = await paletaDoAvatar(buf)
    m.dominantColor = toHex(dominant)
    m.palette = palette
    console.log(
      'cor dominante do avatar:',
      m.dominantColor,
      '-> paleta',
      palette
    )
  }

  let n = 0
  for (const url of perfil.postImages) {
    if (requisicoes >= MAX_REQUISICOES) break
    n += 1
    const saida = `post-${String(n).padStart(2, '0')}.webp`
    const buf = Buffer.from(await (await pega(url)).arrayBuffer())
    registra(
      m,
      `posts/${saida}`,
      `${url.split('?')[0]} (post publico de ${PERFIL})`,
      await otimiza(buf, join(postsDir, saida))
    )
  }
  if (n === 0)
    console.log(
      'o HTML publico nao traz imagens de posts (exigem login): ver BRAND-PENDING.md'
    )
  console.log(`${requisicoes} requisicao(oes) feitas`)
}

async function main() {
  const args = process.argv.slice(2)
  await mkdir(brandDir, { recursive: true })
  const m = await lerManifesto()
  const idx = args.indexOf('--from-dir')
  if (idx >= 0) {
    const pasta = args[idx + 1]
    if (!pasta) throw new Error('--from-dir exige uma pasta')
    await stat(pasta)
    await modoDir(resolve(pasta), m)
  } else if (!args.includes('--placeholders')) {
    await modoOnline(m)
  }
  // Sem rede (--placeholders / --from-dir): recalcula a paleta do avatar ja salvo.
  if (!m.palette) {
    try {
      const { dominant, palette } = await paletaDoAvatar(
        join(brandDir, 'avatar.webp')
      )
      m.dominantColor = toHex(dominant)
      m.palette = palette
    } catch {}
  }
  const paleta = m.palette ?? pickPalette({ r: 184, g: 137, b: 59 })
  await geraPlaceholders(paleta, m)
  await gravaManifesto(m)
  for (const f of m.files)
    console.log(
      `${f.file}  ${f.width}x${f.height}  ${(f.bytes / 1024).toFixed(1)} KB`
    )
}

main().catch((e) => {
  console.error(`erro: ${e.message}`)
  process.exit(1)
})
