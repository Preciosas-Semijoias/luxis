import 'reflect-metadata'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { IS_PUBLIC_KEY } from '@/shared/infra/auth/decorators/public.decorator'

describe('PublicCatalogController (metadados)', () => {
  const proto = PublicCatalogController.prototype

  it('é público, sob /public/v1/catalog, com tag public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicCatalogController)).toBe(
      true
    )
    expect(Reflect.getMetadata('path', PublicCatalogController)).toBe(
      'public/v1/catalog'
    )
    expect(
      Reflect.getMetadata('swagger/apiUseTags', PublicCatalogController)
    ).toEqual(['public'])
  })

  it('cada rota tem Cache-Control e o controller usa o interceptor de cache', () => {
    for (const rota of [proto.list, proto.featured, proto.getBySlug]) {
      expect(Reflect.getMetadata('__headers__', rota)).toContainEqual({
        name: 'Cache-Control',
        value: 'public, max-age=60, stale-while-revalidate=300'
      })
    }
    expect(
      Reflect.getMetadata('__interceptors__', PublicCatalogController)
    ).toBeDefined()
  })
})

describe('controller de categorias públicas', () => {
  it('existe e é público', async () => {
    const { PublicCategoriesController } = await import(
      '@/modules/catalog/presentation/public-categories.controller'
    )
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicCategoriesController)).toBe(
      true
    )
    expect(Reflect.getMetadata('path', PublicCategoriesController)).toBe(
      'public/v1/categories'
    )
  })
})
