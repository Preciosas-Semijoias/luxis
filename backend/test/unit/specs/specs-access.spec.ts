import 'reflect-metadata'
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA
} from '@nestjs/common/constants'
import { Reflector } from '@nestjs/core'
import { readdirSync } from 'fs'
import { join } from 'path'
import { CHECK_POLICIES_KEY } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'

type Ctor = { name: string; prototype: Record<string, unknown> }

// Todo *.controller.ts de presentation/ entra: controller novo é pego sozinho.
const presentationDir = join(
  __dirname,
  '../../../src/modules/specs/presentation'
)
const controllers: Ctor[] = readdirSync(presentationDir)
  .filter((file) => file.endsWith('.controller.ts'))
  .flatMap((file) =>
    Object.entries(
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require(join(presentationDir, file)) as Record<string, unknown>
    )
      .filter(([name]) => name.endsWith('Controller'))
      .map(([, value]) => value as Ctor)
  )

const routesOf = (controller: Ctor): string[] =>
  Object.getOwnPropertyNames(controller.prototype).filter(
    (name) =>
      name !== 'constructor' &&
      typeof controller.prototype[name] === 'function' &&
      Reflect.hasMetadata(METHOD_METADATA, controller.prototype[name] as object)
  )

const EXPECTED_ROUTES = [
  'BatchItemSpecController.items',
  'BatchItemSpecController.openOutOfSpecOccurrences',
  'BatchItemSpecController.setMeasuredWeight',
  'BatchItemSpecController.upsertItem',
  'ModelSupplierSpecController.list',
  'ModelSupplierSpecController.remove',
  'ModelSupplierSpecController.upsert',
  'SpecsComparisonController.comparison'
]

describe('Controllers do módulo de especificações: acesso', () => {
  const reflector = new Reflector()

  it('o módulo tem exatamente estes controllers (um novo precisa entrar aqui, de propósito)', () => {
    expect(controllers.map((c) => c.name).sort()).toEqual([
      'BatchItemSpecController',
      'ModelSupplierSpecController',
      'SpecsComparisonController'
    ])
  })

  it.each(controllers.map((c) => [c.name, c] as const))(
    '%s: JwtAuthGuard e PoliciesGuard no controller, caminho /specs',
    (_name, controller) => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        controller
      ) as unknown[]
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, PoliciesGuard])
      )
      expect(Reflect.getMetadata(PATH_METADATA, controller)).toMatch(/^specs/)
    }
  )

  it('toda rota de todo controller exige ManageQualityPolicy (rota nova sem política falha)', () => {
    const missing: string[] = []
    const all: string[] = []
    for (const controller of controllers) {
      for (const route of routesOf(controller)) {
        all.push(`${controller.name}.${route}`)
        const handler = controller.prototype[route] as () => unknown
        const policies = reflector.get<unknown[]>(CHECK_POLICIES_KEY, handler)
        const ok =
          Array.isArray(policies) &&
          policies.length > 0 &&
          policies.every((p) => p instanceof ManageQualityPolicy)
        if (!ok) missing.push(`${controller.name}.${route}`)
      }
    }
    expect(all.sort()).toEqual(EXPECTED_ROUTES)
    expect(missing).toEqual([])
  })
})
