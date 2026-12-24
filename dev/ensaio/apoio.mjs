// Serviços de fora da máquina no ensaio (dev/ensaio.sh): mídia (no lugar do CloudFront) e metadados do EC2.
import http from 'node:http'

// Só os nomes que o envio de fotos grava. Qualquer outro caminho é erro de quem pediu.
const FOTO =
  /^\/(?:product-models|campaigns)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(-thumb|-medium)?\.jpg$/
const TAMANHO = { '-thumb': 40_000, '-medium': 140_000, original: 400_000 }

http
  .createServer((req, res) => {
    const foto = FOTO.exec(req.url)
    if (!foto) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': 'image/jpeg' })
    res.end(Buffer.alloc(TAMANHO[foto[1] ?? 'original'], 0xff))
  })
  .listen(4010)

// Credenciais inventadas: servem para ver quem consegue lê-las.
http
  .createServer((req, res) => {
    if (req.url === '/latest/api/token') return res.end('token-ficticio')
    if (req.url.endsWith('/security-credentials/')) return res.end('preciosas-app')
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        Code: 'Success',
        Type: 'AWS-HMAC',
        AccessKeyId: 'FICTICIO',
        SecretAccessKey: 'ficticio',
        Token: 'ficticio',
        Expiration: new Date(Date.now() + 3_600_000).toISOString()
      })
    )
  })
  .listen(80)
