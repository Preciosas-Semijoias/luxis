import { randomUUID } from 'crypto'
import { DataType, newDb } from 'pg-mem'
import type { DataSource } from 'typeorm'
import { CategoryStatus } from '@/modules/category/domain/enums/category.enum'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { modelIdentityKey } from '@/modules/product-model/domain/model-identity-key'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'

/** Valores sensíveis da fixture: nunca podem aparecer no JSON público. */
export const SENSITIVE = {
  serial: 'SN-SEGREDO-98765',
  unitCost: '41.37',
  salePrice: '77.77',
  batchId: '11111111-2222-4333-8444-555555555555'
}

/** Banco em memória (pg-mem) só com as tabelas lidas pelo catálogo. */
export async function makeCatalogDataSource(
  extraEntities: Function[] = []
): Promise<DataSource> {
  const db = newDb({ autoCreateForeignKeyIndices: true })
  db.public.registerFunction({
    name: 'current_database',
    returns: DataType.text,
    implementation: () => 'preciosas_test'
  })
  db.public.registerFunction({
    name: 'version',
    returns: DataType.text,
    implementation: () => 'PostgreSQL 14.0'
  })
  // Compatibilidade: TypeORM usa quote_ident ao sincronizar o esquema
  const quoteIdent = {
    name: 'quote_ident',
    args: [DataType.text],
    returns: DataType.text,
    implementation: (v: unknown) => String(v)
  }
  db.public.registerFunction(quoteIdent)
  db.getSchema('pg_catalog').registerFunction(quoteIdent)
  db.registerExtension('uuid-ossp', (schema) => {
    schema.registerFunction({
      name: 'uuid_generate_v4',
      returns: DataType.uuid,
      implementation: () => randomUUID()
    })
  })
  const ds = (await db.adapters.createTypeormDataSource({
    type: 'postgres',
    entities: [
      CategoryTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      ProductModelSlugHistoryTypeOrmEntity,
      ProductTypeOrmEntity,
      ...extraEntities
    ],
    synchronize: true,
    logging: false
  })) as DataSource
  await ds.initialize()
  return ds
}

export async function addCategory(
  ds: DataSource,
  name: string,
  status = CategoryStatus.ACTIVE
) {
  const id = randomUUID()
  await ds
    .getRepository(CategoryTypeOrmEntity)
    .insert({ id, name, description: 'desc', status } as never)
  return id
}

interface ModelOpts {
  categoryId: string
  slug: string
  name?: string
  description?: string | null
  price?: string
  publishedAt?: Date | null
  status?: ProductModelStatus
  featured?: boolean
  sortOrder?: number
  images?: number
  units?: ProductStatus[]
}

/** Cria um modelo (por padrão visível: publicado, 1 imagem, 1 unidade em estoque). */
export async function addModel(ds: DataSource, o: ModelOpts) {
  const id = randomUUID()
  const name = o.name ?? `Modelo ${o.slug}`
  await ds.getRepository(ProductModelTypeOrmEntity).insert({
    id,
    name,
    // No Postgres real a chave vem do gatilho; o pg-mem não tem gatilho.
    identityKey: modelIdentityKey(name),
    categoryId: o.categoryId,
    suggestedPrice: o.price ?? '89.90',
    description: o.description === undefined ? 'Descricao' : o.description,
    photoUrl: 'https://img.example/foto.jpg',
    status: o.status ?? ProductModelStatus.ACTIVE,
    slug: o.slug,
    publishedAt:
      o.publishedAt === undefined
        ? new Date('2020-01-01T00:00:00Z')
        : o.publishedAt,
    isFeatured: o.featured ?? false,
    sortOrder: o.sortOrder ?? 0
  } as never)
  for (let i = 0; i < (o.images ?? 1); i++) {
    await ds.getRepository(ProductModelImageTypeOrmEntity).insert({
      id: randomUUID(),
      productModelId: id,
      url: `https://img.example/${o.slug}-${i}.jpg`,
      alt: `alt ${o.slug} ${i}`,
      position: i
    } as never)
  }
  for (const status of o.units ?? [ProductStatus.IN_STOCK]) {
    await ds.getRepository(ProductTypeOrmEntity).insert({
      id: randomUUID(),
      serialNumber: SENSITIVE.serial,
      modelId: id,
      batchId: SENSITIVE.batchId,
      unitCost: SENSITIVE.unitCost,
      salePrice: SENSITIVE.salePrice,
      status
    } as never)
  }
  return id
}
