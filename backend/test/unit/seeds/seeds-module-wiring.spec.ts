import 'reflect-metadata'
import { getDataSourceToken } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { SeedsModule } from '@/shared/infra/database/seeds/seeds.module'

// O ConfigModule real valida o ambiente ao ser importado (process.exit); aqui só a
// estrutura de providers importa.
jest.mock('@/shared/config/config.module', () => {
  class ConfigModule {}
  return { ConfigModule }
})

/**
 * O seed pega os casos de uso de qualidade com `app.get(...)` num contexto
 * Nest criado só com o SeedsModule. Este teste confere, sem banco, que cada
 * dependência (direta e transitiva) deles tem provider no SeedsModule: quem
 * esquecer um provider falha aqui, não só no `dev:reset`.
 */
type Token = unknown
type Ctor = new (...args: never[]) => unknown
type ProviderDef = {
  provide?: Token
  useClass?: new (...args: never[]) => unknown
}

const providersOf = (mod: unknown): Token[] =>
  (Reflect.getMetadata('providers', mod as object) ?? []) as Token[]

const SEED_USE_CASES = [
  OpenQualityOccurrenceUseCase,
  CancelQualityOccurrenceUseCase,
  DiscardQualityOccurrenceUseCase,
  CreateSupplierDispatchUseCase,
  AddOccurrencesToDispatchUseCase,
  SendSupplierDispatchUseCase,
  ResolveDispatchItemUseCase,
  CloseSupplierDispatchUseCase
]

describe('SeedsModule: providers dos casos de uso de qualidade', () => {
  const provided = new Map<Token, Ctor | undefined>()
  for (const p of providersOf(SeedsModule)) {
    if (typeof p === 'function') {
      provided.set(p, p as never)
    } else {
      const def = p as ProviderDef
      provided.set(def.provide, def.useClass as never)
    }
  }
  // repositórios do TypeOrmModule.forFeature (módulos dinâmicos importados)
  const imports = (Reflect.getMetadata('imports', SeedsModule) ?? []) as {
    providers?: { provide?: Token }[]
  }[]
  for (const imported of imports) {
    for (const p of imported?.providers ?? [])
      provided.set(p.provide, undefined)
  }
  // DataSource vem do TypeOrmCoreModule (global)
  provided.set(DataSource, undefined)
  provided.set(getDataSourceToken(), undefined)

  const dependenciesOf = (cls: Ctor): Token[] => {
    const types = (Reflect.getMetadata('design:paramtypes', cls) ??
      []) as Token[]
    const injected = (Reflect.getMetadata('self:paramtypes', cls) ?? []) as {
      index: number
      param: Token
    }[]
    return types.map(
      (type, index) => injected.find((i) => i.index === index)?.param ?? type
    )
  }

  it.each(SEED_USE_CASES.map((c) => [c.name, c] as const))(
    '%s: toda dependência (transitiva) está provida',
    (_name, useCase) => {
      const missing: string[] = []
      const seen = new Set<Token>()
      const visit = (cls: Ctor, path: string) => {
        for (const dep of dependenciesOf(cls)) {
          if (seen.has(dep)) continue
          seen.add(dep)
          if (!provided.has(dep)) {
            missing.push(
              `${path} -> ${String((dep as { name?: string })?.name ?? dep)}`
            )
            continue
          }
          const impl = provided.get(dep)
          if (impl)
            visit(
              impl,
              `${path} -> ${String((dep as { name?: string })?.name ?? dep)}`
            )
        }
      }
      visit(useCase as never, useCase.name)
      expect(missing).toEqual([])
    }
  )

  it('o detector enxerga um provider ausente (prova de que o teste não é vazio)', () => {
    const fake = class Fake {}
    Reflect.defineMetadata('design:paramtypes', [class Unknown {}], fake)
    expect(dependenciesOf(fake as never).length).toBe(1)
    expect(provided.has(dependenciesOf(fake as never)[0])).toBe(false)
  })
})
