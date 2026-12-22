import { AppDataSource as dataSource } from '@/shared/infra/database/typeorm-datasource'
import { renumberSerials } from '@/shared/infra/database/maintenance/renumber-serials'

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Renumerar troca a tag de peças já etiquetadas: só em dev.')
  }
  await dataSource.initialize()
  try {
    console.log(`Peças renumeradas: ${await renumberSerials(dataSource)}`)
  } finally {
    await dataSource.destroy()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
