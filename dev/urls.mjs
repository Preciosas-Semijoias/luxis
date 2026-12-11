// Mostra onde está cada parte do ambiente de dev, inclusive o endereço para
// abrir no celular (mesma rede Wi-Fi).
import { networkInterfaces } from 'node:os'

const lan = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const host = process.env.PRECIOSAS_DEV_HOST || 'localhost'

const rows = [
  ['App (admin)', `http://${host}:3001`],
  ['Site (institucional e catálogo)', `http://${host}:3002`],
  ['API (Swagger)', `http://${host}:3000/api/docs`],
  ['Serviços simulados (imagens e e-mails)', `http://${host}:4010`],
  ['Caixa de e-mails (Mailpit)', `http://${host}:8025`],
  ['Cognito simulado (cognito-local)', 'http://localhost:9229'],
  ['Postgres', `localhost:${process.env.DB_PORT || 5433} (postgres/postgres, banco preciosas)`]
]

console.log('\nPreciosas Semijoias em desenvolvimento\n')
for (const [name, url] of rows) console.log(`  ${name.padEnd(40)} ${url}`)
console.log(
  '\n  Contas de teste (senha Preciosas@2026dev): admin@ · suporte@ · marina@ · renata@ · julia@preciosas.dev'
)
console.log('  Atalho: botão de chave inglesa no canto da tela (login rápido, servidor dormindo).')
if (lan && host === 'localhost') {
  console.log(
    `\n  Para testar no celular (mesmo Wi-Fi): PRECIOSAS_DEV_HOST=${lan} npm run dev:up\n  e abra http://${lan}:3001 no telefone.`
  )
}
console.log('')
