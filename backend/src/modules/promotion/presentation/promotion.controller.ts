import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import type { UUID } from 'crypto'
import {
  CreatePromotionDto,
  PromotionDraftDto,
  PromotionDto,
  PromotionPageDto,
  PromotionPageQueryDto,
  UpdatePromotionDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import { CreatePromotionUseCase } from '@/modules/promotion/application/use-cases/create-promotion.use-case'
import { DuplicatePromotionUseCase } from '@/modules/promotion/application/use-cases/duplicate-promotion.use-case'
import { EndPromotionUseCase } from '@/modules/promotion/application/use-cases/end-promotion.use-case'
import { GetPromotionPageUseCase } from '@/modules/promotion/application/use-cases/get-promotion-page.use-case'
import { GetPromotionUseCase } from '@/modules/promotion/application/use-cases/get-promotion.use-case'
import { UpdatePromotionUseCase } from '@/modules/promotion/application/use-cases/update-promotion.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManagePromotionPolicy } from '@/shared/infra/auth/policies/promotion/manage-promotion.policy'

/**
 * Promoções por peça: só a administração (revendedora recebe 403). O
 * PoliciesGuard só lê a política do método, então ela vai em cada rota.
 */
@ApiTags('Promotions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('promotions')
export class PromotionController {
  constructor(
    private readonly createUseCase: CreatePromotionUseCase,
    private readonly updateUseCase: UpdatePromotionUseCase,
    private readonly endUseCase: EndPromotionUseCase,
    private readonly duplicateUseCase: DuplicatePromotionUseCase,
    private readonly pageUseCase: GetPromotionPageUseCase,
    private readonly getUseCase: GetPromotionUseCase
  ) {}

  @ApiOperation({
    summary: 'List promotions (admin), filter by computed status and name',
    operationId: 'getPromotionsPage'
  })
  @ApiResponse({ status: 200, type: PromotionPageDto })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(200)
  @Get('page')
  async page(@Query() query: PromotionPageQueryDto): Promise<PromotionPageDto> {
    return this.pageUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'Promotion detail with per-target consumed/reserved/remaining',
    operationId: 'getPromotion'
  })
  @ApiResponse({ status: 200, type: PromotionDto })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(200)
  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string): Promise<PromotionDto> {
    return this.getUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Create a promotion',
    description:
      'Preço fixo e limite de unidades só em alvo por modelo; percentual de 0 (exclusive) a 100; preço fixo abaixo do preço base atual; término depois do início. Falhas respondem 400 com mensagem em português.',
    operationId: 'createPromotion'
  })
  @ApiResponse({ status: 201, type: PromotionDto })
  @ApiResponse({ status: 400, description: 'Invalid promotion' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreatePromotionDto,
    @CurrentUser() user: UserPayload
  ): Promise<PromotionDto> {
    return this.createUseCase.execute(user, dto)
  }

  @ApiOperation({
    summary: 'Edit a promotion',
    description:
      'Nome e término sempre (promoção encerrada à mão só aceita o nome). Início, tipo, alvos e valores só antes de começar. Depois de começar, `targets` deve repetir os mesmos alvos (por id) e valores, e o limite só pode aumentar (vazio = sem limite).',
    operationId: 'updatePromotion'
  })
  @ApiResponse({ status: 200, type: PromotionDto })
  @ApiResponse({ status: 400, description: 'Invalid or not allowed change' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePromotionDto
  ): Promise<PromotionDto> {
    return this.updateUseCase.execute(id as UUID, dto)
  }

  @ApiOperation({
    summary: 'End a promotion now',
    description:
      'Grava o encerramento (`endedAt`); a promoção sai da vitrine e das cotações. Já encerrada responde 409.',
    operationId: 'endPromotion'
  })
  @ApiResponse({ status: 200, type: PromotionDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  @ApiResponse({ status: 409, description: 'Already ended' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(200)
  @Post(':id/end')
  async end(@Param('id', ParseUUIDPipe) id: string): Promise<PromotionDto> {
    return this.endUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Draft a copy of a promotion for the form',
    description:
      'Não grava nada: devolve o rascunho com nome "… (cópia)", alvos e valores iguais e datas vazias, para o formulário preencher e enviar em POST /promotions.',
    operationId: 'duplicatePromotion'
  })
  @ApiResponse({ status: 200, type: PromotionDraftDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  @CheckPolicies(new ManagePromotionPolicy())
  @HttpCode(200)
  @Post(':id/duplicate')
  async duplicate(
    @Param('id', ParseUUIDPipe) id: string
  ): Promise<PromotionDraftDto> {
    return this.duplicateUseCase.execute(id as UUID)
  }
}
