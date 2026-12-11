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
  PromotionDto,
  UpdatePromotionDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import { toPromotionDto } from '@/modules/promotion/application/mappers/promotion.mapper'
import {
  assertUnitLimit,
  assertWindow,
  normalizeTargets,
  type TargetInput
} from '@/modules/promotion/application/services/promotion-targets'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository,
  type PromotionTargetWrite,
  type PromotionView
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'

const STARTED = 'A promoção já começou: '

@Injectable()
export class UpdatePromotionUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository,
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly catalog: Pick<
      CatalogQueryRepository,
      'findPricesByModelIds'
    >
  ) {}

  /**
   * Nome sempre. `endsAt` sempre (menos em promoção encerrada à mão, que só
   * troca o nome). `startsAt`, tipo, alvos e valores só antes de começar; depois
   * de começar o limite de um alvo só pode aumentar (ou sair).
   */
  async execute(
    id: UUID,
    dto: UpdatePromotionDto,
    now: Date = new Date()
  ): Promise<PromotionDto> {
    const view = await this.promotions.findById(id)
    if (!view) throw new NotFoundException('Promoção não encontrada.')

    const patch: Parameters<PromotionAdminRepository['update']>[1] = {}
    if (dto.name !== undefined) patch.name = dto.name.trim()
    if (dto.campaignId !== undefined)
      patch.campaignId = dto.campaignId as UUID | null

    if (view.endedAt !== null) {
      if (
        dto.endsAt !== undefined ||
        dto.startsAt !== undefined ||
        dto.kind !== undefined ||
        dto.targets !== undefined ||
        dto.campaignId !== undefined
      ) {
        throw new BadRequestException(
          'Promoção encerrada: só o nome pode ser alterado.'
        )
      }
    } else if (view.startsAt.getTime() <= now.getTime()) {
      await this.applyStarted(view, dto, patch)
    } else {
      await this.applyScheduled(view, dto, patch)
    }

    if (Object.keys(patch).length > 0)
      await this.promotions.update(id, patch, now)
    const fresh = await this.promotions.findById(id)
    if (!fresh) throw new NotFoundException('Promoção não encontrada.')
    return toPromotionDto(fresh, now)
  }

  private async applyScheduled(
    view: PromotionView,
    dto: UpdatePromotionDto,
    patch: Parameters<PromotionAdminRepository['update']>[1]
  ): Promise<void> {
    const startsAt = dto.startsAt ?? view.startsAt
    const endsAt = dto.endsAt ?? view.endsAt
    assertWindow(startsAt, endsAt)
    if (dto.startsAt !== undefined) patch.startsAt = dto.startsAt
    if (dto.endsAt !== undefined) patch.endsAt = dto.endsAt
    const kind = dto.kind ?? view.kind
    if (dto.kind !== undefined) patch.kind = dto.kind
    if (dto.targets === undefined && dto.kind === undefined) return

    const owned = new Set(view.targets.map((t) => t.id as string))
    const inputs: TargetInput[] =
      dto.targets ??
      view.targets.map((t) => ({
        id: t.id,
        productModelId: t.productModelId,
        categoryId: t.categoryId,
        value: t.value,
        unitLimit: t.unitLimit
      }))
    if (inputs.some((t) => t.id !== undefined && !owned.has(t.id))) {
      throw new BadRequestException(
        'O alvo informado não pertence a esta promoção.'
      )
    }
    patch.targets = await normalizeTargets(
      kind,
      inputs,
      this.catalog,
      this.promotions
    )
  }

  private async applyStarted(
    view: PromotionView,
    dto: UpdatePromotionDto,
    patch: Parameters<PromotionAdminRepository['update']>[1]
  ): Promise<void> {
    if (
      dto.startsAt !== undefined &&
      dto.startsAt.getTime() !== view.startsAt.getTime()
    ) {
      throw new BadRequestException(
        `${STARTED}a data de início não pode mudar.`
      )
    }
    if (dto.kind !== undefined && dto.kind !== view.kind) {
      throw new BadRequestException(`${STARTED}o tipo não pode mudar.`)
    }
    if (dto.endsAt !== undefined) {
      assertWindow(view.startsAt, dto.endsAt)
      patch.endsAt = dto.endsAt
    }
    if (dto.targets === undefined) return

    const byId = new Map(view.targets.map((t) => [t.id as string, t]))
    const sentIds = dto.targets.map((t) => t.id)
    if (
      dto.targets.length !== view.targets.length ||
      sentIds.some((sid) => sid === undefined || !byId.has(sid)) ||
      new Set(sentIds).size !== sentIds.length
    ) {
      throw new BadRequestException(
        `${STARTED}não é possível adicionar, remover nem trocar alvos.`
      )
    }
    const writes: PromotionTargetWrite[] = []
    for (const sent of dto.targets) {
      const old = byId.get(sent.id as string)
      if (!old) continue
      if (
        (sent.productModelId ?? null) !== old.productModelId ||
        (sent.categoryId ?? null) !== old.categoryId
      ) {
        throw new BadRequestException(`${STARTED}o alvo não pode ser trocado.`)
      }
      if (Number(sent.value) !== Number(old.value)) {
        throw new BadRequestException(`${STARTED}o valor não pode mudar.`)
      }
      // omitido = mantém o limite atual; null = remove (só aumenta ou tira)
      const limit =
        sent.unitLimit === undefined ? old.unitLimit : sent.unitLimit
      assertUnitLimit(limit)
      if (limit !== null && (old.unitLimit === null || limit < old.unitLimit)) {
        throw new BadRequestException(
          'O limite de unidades só pode aumentar depois que a promoção começa.'
        )
      }
      writes.push({
        id: old.id,
        productModelId: old.productModelId,
        categoryId: old.categoryId,
        value: Number(old.value).toFixed(2),
        unitLimit: limit
      })
    }
    patch.targets = writes
  }
}
