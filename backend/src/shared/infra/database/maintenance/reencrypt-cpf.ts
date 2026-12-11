import { NestFactory } from '@nestjs/core'
import { AppModule } from '@/app.module'
import { CustomerCpfService } from '@/modules/customer/application/services/customer-cpf.service'

/**
 * Re-cifra os CPFs de formato antigo (`v1:`/`v1k:`) com o id da cliente no
 * contexto de cifra. Rodar antes de a política da chave KMS exigir `customer_id`.
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn']
  })
  try {
    const n = await app
      .get(CustomerCpfService, { strict: false })
      .upgradeLegacyCiphers()
    console.log(`CPFs re-cifrados: ${n}`)
  } catch (error) {
    console.error(
      'Falha ao re-cifrar:',
      error instanceof Error ? error.message : String(error)
    )
    process.exitCode = 1
  } finally {
    await app.close()
  }
}

main()
