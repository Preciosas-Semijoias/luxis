// node --test dev/mock-services/server.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = 4100 + Math.floor(Math.random() * 800)
const BASE = `http://127.0.0.1:${PORT}`
let child

before(async () => {
  child = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'server.mjs')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), 'mock-s3-')) },
    stdio: 'ignore'
  })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('mock não subiu')
})
after(() => child?.kill())

const post = (body, headers = {}) => fetch(`${BASE}/media/bucket`, { method: 'POST', body, headers })

test('POST sem corpo devolve 400, não 500', async () => {
  assert.equal((await post(undefined)).status, 400)
})

test('POST multipart vazio ou sem arquivo devolve 400', async () => {
  const empty = await post('', { 'content-type': 'multipart/form-data; boundary=x' })
  assert.equal(empty.status, 400)
  const noFile = new FormData()
  noFile.set('key', 'product-models/a.jpg')
  assert.equal((await post(noFile)).status, 400)
})

test('POST válido continua 204', async () => {
  const form = new FormData()
  form.set('key', 'product-models/ok.jpg')
  form.set('file', new Blob(['x'], { type: 'image/jpeg' }), 'ok.jpg')
  assert.equal((await post(form)).status, 204)
})

test('aceita a miniatura <uuid>-thumb.jpg, serve como image/jpeg e apaga', async () => {
  const key = 'product-models/123e4567-e89b-42d3-a456-426614174000-thumb.jpg'
  const form = new FormData()
  form.set('key', key)
  form.set('Content-Type', 'image/jpeg')
  form.set('file', new Blob(['x'], { type: 'image/jpeg' }), 'thumb.jpg')
  assert.equal((await post(form)).status, 204)
  const got = await fetch(`${BASE}/media/files/${key}`)
  assert.equal(got.headers.get('content-type'), 'image/jpeg')
  assert.equal(await got.text(), 'x')
  assert.equal((await fetch(`${BASE}/media/bucket/${key}`, { method: 'DELETE' })).status, 204)
})

test('variante ausente devolve 404; as outras chaves ausentes, placeholder', async () => {
  const id = 'product-models/223e4567-e89b-42d3-a456-426614174000'
  for (const suffix of ['-medium.jpg', '-thumb.jpg']) {
    assert.equal((await fetch(`${BASE}/media/files/${id}${suffix}`)).status, 404)
  }
  for (const key of [`${id}.jpg`, 'seed/anel']) {
    const got = await fetch(`${BASE}/media/files/${key}`)
    assert.equal(got.status, 200)
    assert.equal(got.headers.get('content-type'), 'image/svg+xml')
  }
})
