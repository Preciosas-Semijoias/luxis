import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type {
  CartRuleDto,
  UpdateCartRuleDto
} from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDto } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import {
  assertCrossRules,
  assertKind,
  assertMaxUses,
  assertPerCustomerUses,
  assertWindow,
  normalizeCode,
  normalizeCustomerShape,
  normalizeExcludePromoted,
  normalizeFirstPurchaseOnly,
  normalizeMinItems,
  normalizeName,
  normalizeOptionalMoney,
  normalizeParamsShape,
  normalizePriority,
  normalizeRule,
  normalizeScopeShape,
  normalizeStackable
} from '@/modules/cart-rule/application/services/cart-rule-input'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository,
  type CartRulePatch,
  type CartRuleView
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'

const STARTED = 'A regra já começou: '

/** Campos que só valem antes de a regra começar (nome, fim e limites são à parte). */
const STRUCTURAL = [
  'kind',
  'code',
  'startsAt',
  'scope',
  'excludePromoted',
  'stackable',
  'priority',
  'firstPurchaseOnly',
  'minOrderTotal',
  'minItems',
  'params',
  'customerIds'
] as const

const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x).sort(([a], [b]) => a.localeCompare(b))
        )
      : x
  )
const sameSet = (a: string[], b: string[]) =>
  canon([...a].sort()) === canon([...b].sort())

@Injectable()
export class UpdateCartRuleUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository,
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly catalog: Pick<
      CatalogQueryRepository,
      'findPricesByModelIds'
    >
  ) {}

  /**
   * Antes de começar: tudo. Depois: nome, fim e AUMENTO de `maxUses` e de
   * `perCustomerUses` (null remove o limite; omitido mantém). Encerrada à mão:
   * só o nome. Estender o fim de uma regra cujo prazo já passou é permitido.
   * Esta leitura é só para dar mensagens claras: o repositório reconfere tudo
   * sob o `FOR UPDATE` (a regra pode ter começado/encerrado/consumido entre a
   * leitura e a gravação) e responde 409. As regras cruzadas (escopo x parâmetros) também são
   * refeitas lá, sob o lock, sobre o estado mesclado (`assertCrossRules`).
   */
  async execute(
    id: UUID,
    dto: UpdateCartRuleDto,
    now: Date = new Date()
  ): Promise<CartRuleDto> {
    const view = await this.rules.findById(id)
    if (!view) throw new NotFoundException('Regra não encontrada.')

    const patch: CartRulePatch = {}
    if (dto.name !== undefined) patch.name = normalizeName(dto.name)
    if (dto.campaignId !== undefined)
      patch.campaignId = dto.campaignId as UUID | null

    if (view.endedAt !== null) {
      const touched = [
        ...STRUCTURAL,
        'endsAt',
        'maxUses',
        'perCustomerUses',
        'campaignId'
      ].some((k) => (dto as Record<string, unknown>)[k] !== undefined)
      if (touched)
        throw new BadRequestException(
          'Regra encerrada: só o nome pode ser alterado.'
        )
    } else if (view.startsAt.getTime() <= now.getTime()) {
      this.applyStarted(view, dto, patch)
    } else {
      await this.applyScheduled(view, dto, patch)
    }

    if (Object.keys(patch).length > 0)
      await this.rules.update(id, patch, now, (state) =>
        assertCrossRules(state, this.catalog)
      )
    const fresh = await this.rules.findById(id)
    if (!fresh) throw new NotFoundException('Regra não encontrada.')
    return toCartRuleDto(fresh, now)
  }

  private limits(
    view: CartRuleView,
    dto: UpdateCartRuleDto,
    patch: CartRulePatch,
    onlyIncrease: boolean
  ): void {
    if (dto.maxUses !== undefined) {
      const v = assertMaxUses(dto.maxUses)
      if (
        onlyIncrease &&
        v !== null &&
        (view.maxUses === null || v < view.maxUses)
      )
        throw new BadRequestException(
          'O limite de usos só pode aumentar depois que a regra começa.'
        )
      if (v !== null && v < view.usesConsumed)
        throw new BadRequestException(
          'O limite de usos não pode ficar abaixo dos usos já consumidos.'
        )
      patch.maxUses = v
    }
    if (dto.perCustomerUses !== undefined) {
      const v = assertPerCustomerUses(dto.perCustomerUses)
      if (
        onlyIncrease &&
        v !== null &&
        (view.perCustomerUses === null || v < view.perCustomerUses)
      )
        throw new BadRequestException(
          'O limite por cliente só pode aumentar depois que a regra começa.'
        )
      patch.perCustomerUses = v
    }
  }

  private applyStarted(
    view: CartRuleView,
    dto: UpdateCartRuleDto,
    patch: CartRulePatch
  ): void {
    const must = (same: boolean, what: string) => {
      if (!same)
        throw new BadRequestException(`${STARTED}${what} não pode mudar.`)
    }
    // reenviar o valor atual (formulário completo) é aceito; mudar não
    if (dto.startsAt !== undefined)
      must(
        dto.startsAt?.getTime?.() === view.startsAt.getTime(),
        'a data de início'
      )
    if (dto.kind !== undefined)
      must(assertKind(dto.kind) === view.kind, 'o tipo')
    if (dto.code !== undefined)
      must(normalizeCode(dto.code) === view.code, 'o código')
    if (dto.scope !== undefined) {
      const s = normalizeScopeShape(dto.scope)
      must(
        s.all === view.scope.all &&
          sameSet(s.models, view.scope.models) &&
          sameSet(s.categories, view.scope.categories),
        'o escopo'
      )
    }
    if (dto.params !== undefined)
      must(
        canon(normalizeParamsShape(view.kind, dto.params)) ===
          canon(view.params),
        'os parâmetros'
      )
    if (dto.excludePromoted !== undefined)
      must(
        normalizeExcludePromoted(dto.excludePromoted) === view.excludePromoted,
        'a exclusão de promovidas'
      )
    if (dto.stackable !== undefined)
      must(
        normalizeStackable(dto.stackable) === view.stackable,
        'a combinação com outras regras'
      )
    if (dto.priority !== undefined)
      must(normalizePriority(dto.priority) === view.priority, 'a prioridade')
    if (dto.firstPurchaseOnly !== undefined)
      must(
        normalizeFirstPurchaseOnly(dto.firstPurchaseOnly) ===
          view.firstPurchaseOnly,
        'a condição de primeira compra'
      )
    if (dto.minOrderTotal !== undefined)
      must(
        normalizeOptionalMoney(
          dto.minOrderTotal,
          'O valor mínimo do pedido'
        ) === view.minOrderTotal,
        'o valor mínimo do pedido'
      )
    if (dto.minItems !== undefined)
      must(
        normalizeMinItems(dto.minItems) === view.minItems,
        'o mínimo de peças'
      )
    if (dto.customerIds !== undefined)
      must(
        sameSet(normalizeCustomerShape(dto.customerIds), view.customerIds),
        'a lista de clientes'
      )

    if (dto.endsAt !== undefined) {
      assertWindow(view.startsAt, dto.endsAt)
      patch.endsAt = dto.endsAt
    }
    this.limits(view, dto, patch, true)
  }

  private async applyScheduled(
    view: CartRuleView,
    dto: UpdateCartRuleDto,
    patch: CartRulePatch
  ): Promise<void> {
    assertWindow(dto.startsAt ?? view.startsAt, dto.endsAt ?? view.endsAt)
    if (dto.endsAt !== undefined) patch.endsAt = dto.endsAt
    this.limits(view, dto, patch, false)

    const rec = dto as Record<string, unknown>
    const touched = STRUCTURAL.filter((k) => rec[k] !== undefined)
    if (touched.length === 0) return

    // Revalida a regra inteira (tipo x parâmetros x escopo x combo) já com as mudanças.
    const write = await normalizeRule(
      {
        name: view.name,
        kind: dto.kind ?? view.kind,
        code: dto.code !== undefined ? dto.code : view.code,
        startsAt: dto.startsAt ?? view.startsAt,
        endsAt: dto.endsAt ?? view.endsAt,
        scope: dto.scope ?? view.scope,
        excludePromoted: dto.excludePromoted ?? view.excludePromoted,
        stackable: dto.stackable ?? view.stackable,
        priority: dto.priority ?? view.priority,
        maxUses: dto.maxUses !== undefined ? dto.maxUses : view.maxUses,
        perCustomerUses:
          dto.perCustomerUses !== undefined
            ? dto.perCustomerUses
            : view.perCustomerUses,
        firstPurchaseOnly: dto.firstPurchaseOnly ?? view.firstPurchaseOnly,
        minOrderTotal:
          dto.minOrderTotal !== undefined
            ? dto.minOrderTotal
            : view.minOrderTotal,
        minItems: dto.minItems !== undefined ? dto.minItems : view.minItems,
        params: dto.params ?? view.params,
        customerIds: dto.customerIds ?? view.customerIds
      },
      { catalog: this.catalog, admin: this.rules }
    )
    for (const k of touched) {
      if (k === 'params') continue
      ;(patch as Record<string, unknown>)[k] = write[k]
    }
    if (touched.includes('kind') || touched.includes('params')) {
      patch.params = write.params
      // o repositório recusa (409) se o tipo gravado mudou desde esta leitura
      patch.validatedKind = write.kind
    }
  }
}
