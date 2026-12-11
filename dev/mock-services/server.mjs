// Serviços externos simulados para desenvolvimento do sistema.
//
// - Cloudinary: upload (direto do navegador ou pelo SDK do backend), exclusão
//   e entrega das imagens. Caminhos com /seed/ geram um placeholder.
// - MailerSend: recebe o POST /v1/email, guarda e repassa ao Mailpit.
// - Painel em GET / com as imagens enviadas e os e-mails (com os links
//   clicáveis, ex.: redefinição de senha).
//
// Sem dependências: só Node (>= 22). Dados ficam em DATA_DIR (volume Docker).

import { createServer } from 'node:http'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT ?? 4010)
const DATA_DIR = process.env.DATA_DIR ?? join(process.cwd(), '.mock-data')
const UPLOAD_DIR = join(DATA_DIR, 'uploads')
// URL pela qual o NAVEGADOR enxerga este serviço (no celular, use o IP do Mac)
const PUBLIC_URL = (process.env.MOCKS_PUBLIC_URL ?? `http://localhost:${PORT}`).replace(/\/+$/, '')
const MAILPIT_URL = process.env.MAILPIT_URL?.replace(/\/+$/, '')
const MAILPIT_PUBLIC_URL = (process.env.MAILPIT_PUBLIC_URL ?? 'http://localhost:8025').replace(/\/+$/, '')

await mkdir(UPLOAD_DIR, { recursive: true })

/** @type {{id:string,url:string,folder:string,bytes:number,at:string}[]} */
const uploads = []
/** @type {{id:string,at:string,to:string[],subject:string,html:string,text:string,links:string[],forwarded:boolean}[]} */
const emails = []

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif'
}
const EXT_BY_MIME = Object.fromEntries(Object.entries(MIME).map(([k, v]) => [v, k]))

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': '*'
}

function send(res, status, body, headers = {}) {
  const isBuffer = Buffer.isBuffer(body)
  const payload = isBuffer || typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, {
    ...cors,
    ...(isBuffer || typeof body === 'string' ? {} : { 'Content-Type': 'application/json' }),
    ...headers
  })
  res.end(payload)
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function parseForm(req, raw) {
  const request = new Request('http://mock/upload', {
    method: 'POST',
    headers: { 'content-type': req.headers['content-type'] ?? '' },
    body: raw
  })
  const ct = req.headers['content-type'] ?? ''
  if (ct.includes('application/json')) return new Map(Object.entries(await request.json()))
  return await request.formData()
}

/** Aceita File/Blob, data URI ou base64 puro. URL remota é só referenciada. */
async function toBuffer(file) {
  if (file && typeof file === 'object' && 'arrayBuffer' in file) {
    return { buffer: Buffer.from(await file.arrayBuffer()), mime: file.type || 'image/jpeg' }
  }
  if (typeof file === 'string') {
    const dataUri = file.match(/^data:([^;]+);base64,(.*)$/s)
    if (dataUri) return { buffer: Buffer.from(dataUri[2], 'base64'), mime: dataUri[1] }
    if (/^https?:\/\//.test(file)) return { remote: file }
    return { buffer: Buffer.from(file, 'base64'), mime: 'image/jpeg' }
  }
  return null
}

async function handleUpload(req, res, cloud) {
  const raw = await readBody(req)
  const form = await parseForm(req, raw)
  const folder = String(form.get('folder') ?? 'uploads').replace(/[^\w/-]/g, '')
  const parsed = await toBuffer(form.get('file'))
  if (!parsed) return send(res, 400, { error: { message: 'Missing required parameter - file' } })
  if (parsed.remote) {
    return send(res, 200, { secure_url: parsed.remote, url: parsed.remote, public_id: parsed.remote })
  }
  const id = randomUUID().slice(0, 12)
  const ext = EXT_BY_MIME[parsed.mime] ?? '.jpg'
  const name = `${folder.replaceAll('/', '__')}__${id}${ext}`
  await writeFile(join(UPLOAD_DIR, name), parsed.buffer)
  const version = Math.floor(Date.now() / 1000)
  const url = `${PUBLIC_URL}/cloudinary/${cloud}/image/upload/v${version}/${folder}/${id}${ext}`
  uploads.unshift({ id, url, folder, bytes: parsed.buffer.length, at: new Date().toISOString() })
  console.log(`[cloudinary] upload ${folder}/${id}${ext} (${parsed.buffer.length} bytes)`)
  send(res, 200, {
    public_id: `${folder}/${id}`,
    version,
    format: ext.slice(1),
    resource_type: 'image',
    type: 'upload',
    bytes: parsed.buffer.length,
    width: 500,
    height: 500,
    folder,
    created_at: new Date().toISOString(),
    url,
    secure_url: url
  })
}

function placeholderSvg(label) {
  const hue = [...label].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
  const text = label.replace(/[-_]/g, ' ').replace(/\.\w+$/, '').slice(0, 24)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue} 55% 82%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 45% 62%)"/>
  </linearGradient></defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="300" cy="260" r="90" fill="none" stroke="#fff" stroke-width="14" opacity=".85"/>
  <circle cx="300" cy="170" r="22" fill="#fff" opacity=".9"/>
  <text x="300" y="450" font-family="system-ui,sans-serif" font-size="38" text-anchor="middle" fill="#fff">${text}</text>
</svg>`
}

async function handleImage(res, path) {
  // /cloudinary/<cloud>/image/upload/[transformações/][v123/]<folder...>/<id>.<ext>
  const file = path.split('/').pop() ?? ''
  const id = file.replace(/\.\w+$/, '')
  const names = await readdir(UPLOAD_DIR)
  const match = names.find((n) => n.endsWith(`__${id}${extname(file)}`) || n.includes(`__${id}.`))
  if (match) {
    const buffer = await readFile(join(UPLOAD_DIR, match))
    return send(res, 200, buffer, {
      'Content-Type': MIME[extname(match)] ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400'
    })
  }
  // Sementes (/seed/<slug>) e imagens que sumiram viram placeholder
  send(res, 200, placeholderSvg(id || 'preciosas'), {
    'Content-Type': 'image/svg+xml',
    'Cache-Control': 'public, max-age=86400'
  })
}

function extractLinks(html, text) {
  const found = new Set()
  for (const m of `${html} ${text}`.matchAll(/https?:\/\/[^\s"'<>]+/g)) found.add(m[0].replace(/&amp;/g, '&'))
  return [...found]
}

async function forwardToMailpit(mail) {
  if (!MAILPIT_URL) return false
  try {
    const r = await fetch(`${MAILPIT_URL}/api/v1/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        From: { Email: mail.from?.email ?? 'noreply@preciosas.dev', Name: mail.from?.name ?? 'Preciosas Semijoias' },
        To: (mail.to ?? []).map((t) => ({ Email: t.email, Name: t.name ?? '' })),
        Subject: mail.subject ?? '(sem assunto)',
        HTML: mail.html ?? '',
        Text: mail.text ?? ''
      })
    })
    return r.ok
  } catch {
    return false
  }
}

async function handleEmail(req, res) {
  const mail = JSON.parse((await readBody(req)).toString() || '{}')
  if (!mail.to?.length) {
    return send(res, 422, { message: 'The to field is required.', errors: { to: ['required'] } })
  }
  const entry = {
    id: randomUUID(),
    at: new Date().toISOString(),
    to: mail.to.map((t) => t.email),
    subject: mail.subject ?? '(sem assunto)',
    html: mail.html ?? '',
    text: mail.text ?? '',
    links: extractLinks(mail.html ?? '', mail.text ?? ''),
    forwarded: await forwardToMailpit(mail)
  }
  emails.unshift(entry)
  console.log(`[mailersend] "${entry.subject}" para ${entry.to.join(', ')}`)
  for (const link of entry.links) console.log(`[mailersend]   link: ${link}`)
  send(res, 202, '', { 'X-Message-Id': entry.id })
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function panel() {
  const mailRows = emails
    .slice(0, 30)
    .map(
      (m) => `<li><div><b>${esc(m.subject)}</b> <span class="muted">para ${esc(m.to.join(', '))} · ${new Date(m.at).toLocaleString('pt-BR')}</span></div>
      ${m.links.map((l) => `<a class="link" href="${esc(l)}" target="_blank">${esc(l.length > 90 ? `${l.slice(0, 90)}…` : l)}</a>`).join('')}</li>`
    )
    .join('')
  const imgs = uploads
    .slice(0, 40)
    .map((u) => `<a href="${esc(u.url)}" target="_blank"><img src="${esc(u.url)}" alt="" loading="lazy"><span>${esc(u.folder)}</span></a>`)
    .join('')
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Preciosas Semijoias · serviços simulados</title><meta http-equiv="refresh" content="10">
<style>body{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#141016;color:#eee;max-width:960px}
h1{font-size:22px}h2{font-size:17px;margin-top:28px}.muted{color:#999;font-size:13px}a{color:#d58cf0}
ul{list-style:none;padding:0}li{background:#211a24;border-radius:10px;padding:12px;margin-bottom:8px}
.link{display:block;margin-top:6px;word-break:break-all;font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}
.grid a{display:block;background:#211a24;border-radius:10px;overflow:hidden;font-size:12px;text-decoration:none}
.grid img{width:100%;aspect-ratio:1;object-fit:cover;display:block}.grid span{display:block;padding:6px;color:#bbb}</style></head>
<body><h1>Preciosas Semijoias · serviços simulados</h1>
<p class="muted">Cloudinary e MailerSend falsos para desenvolvimento. Atualiza a cada 10 s.
${MAILPIT_URL ? `Caixa de entrada completa: <a href="${MAILPIT_PUBLIC_URL}" target="_blank">Mailpit</a>.` : ''}</p>
<h2>E-mails enviados (${emails.length})</h2>${mailRows ? `<ul>${mailRows}</ul>` : '<p class="muted">Nenhum e-mail ainda. Peça "Esqueci a senha" no app.</p>'}
<h2>Imagens enviadas (${uploads.length})</h2>${imgs ? `<div class="grid">${imgs}</div>` : '<p class="muted">Nenhum upload ainda. Cadastre um modelo com foto.</p>'}
</body></html>`
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://mock')
  const path = url.pathname
  try {
    if (req.method === 'OPTIONS') return send(res, 204, '')
    if (path === '/health') return send(res, 200, { status: 'ok', uploads: uploads.length, emails: emails.length })
    if (path === '/' || path === '/index.html') return send(res, 200, panel(), { 'Content-Type': 'text/html; charset=utf-8' })
    if (path === '/api/emails') return send(res, 200, emails)
    if (path === '/api/uploads') return send(res, 200, uploads)

    // Cloudinary API (o SDK usa upload_prefix + /v1_1/<cloud>/image/<ação>)
    const api = path.match(/^\/cloudinary\/v1_1\/([^/]+)\/(image|auto)\/(upload|destroy)$/)
    if (api && req.method === 'POST') {
      if (api[3] === 'destroy') {
        await readBody(req)
        return send(res, 200, { result: 'ok' })
      }
      return await handleUpload(req, res, api[1])
    }
    if (path.startsWith('/cloudinary/') && req.method === 'GET') return await handleImage(res, path)

    // MailerSend API
    if (path === '/mailersend/v1/email' && req.method === 'POST') return await handleEmail(req, res)
    if (path.startsWith('/mailersend/')) return send(res, 200, {})

    send(res, 404, { message: `Rota simulada inexistente: ${req.method} ${path}` })
  } catch (error) {
    console.error('[mock] erro', error)
    send(res, 500, { message: String(error?.message ?? error) })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[mock] serviços simulados em ${PUBLIC_URL} (painel em /)`)
  if (!existsSync(UPLOAD_DIR)) console.warn('[mock] pasta de uploads ausente')
})
