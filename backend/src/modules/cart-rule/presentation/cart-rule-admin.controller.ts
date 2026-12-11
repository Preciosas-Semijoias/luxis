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
  CartRuleDraftDto,
  CartRuleDto,
  CartRulePageDto,
  CartRulePageQueryDto,
  CreateCartRuleDto,
  UpdateCartRuleDto
} from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { CreateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/create-cart-rule.use-case'
import { DuplicateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/duplicate-cart-rule.use-case'
import { EndCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/end-cart-rule.use-case'
import { GetCartRulePageUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule-page.use-case'
import { GetCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule.use-case'
import { UpdateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/update-cart-rule.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageCartRulePolicy } from '@/shared/infra/auth/policies/cart-rule/manage-cart-rule.policy'

/**
 * Regras de carrinho e cupons: só a administração (revendedora recebe 403). O
 * PoliciesGuard só lê a política do método, então ela vai em cada rota.
 */
@ApiTags('Cart rules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('cart-rules')
export class CartRuleAdminController {
  constructor(
    private readonly createUseCase: CreateCartRuleUseCase,
    private readonly updateUseCase: UpdateCartRuleUseCase,
    private readonly endUseCase: EndCartRuleUseCase,
    private readonly duplicateUseCase: DuplicateCartRuleUseCase,
    private readonly pageUseCase: GetCartRulePageUseCase,
    private readonly getUseCase: GetCartRuleUseCase
  ) {}

  @ApiOperation({
    summary:
      'List cart rules and coupons (admin), filter by computed status, kind and name/code',
    operationId: 'getCartRulesPage'
  })
  @ApiResponse({ status: 200, type: CartRulePageDto })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(200)
  @Get('page')
  async page(@Query() query: CartRulePageQueryDto): Promise<CartRulePageDto> {
    return this.pageUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'Cart rule detail with consumed/reserved/remaining usage',
    operationId: 'getCartRule'
  })
  @ApiResponse({ status: 200, type: CartRuleDto })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Cart rule not found' })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(200)
  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string): Promise<CartRuleDto> {
    return this.getUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Create a cart rule or coupon',
    description:
      'Parâmetros por tipo (ver `params`). Percentual de desconto de pedido entre 0 e 100 (exclusive); valores com até 2 casas e 10 dígitos inteiros; `maxUses` de 1 a 1.000.000; código de 3 a 32 caracteres [A-Z0-9_-] (aparado, em maiúsculas; vazio é inválido, ausente ou null = regra automática); término depois do início; escopo com ao menos modelos, categorias ou catálogo todo. Falhas respondem 400 com mensagem em português; código duplicado responde 409.',
    operationId: 'createCartRule'
  })
  @ApiResponse({ status: 201, type: CartRuleDto })
  @ApiResponse({ status: 400, description: 'Invalid cart rule' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 409, description: 'Coupon code already exists' })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateCartRuleDto,
    @CurrentUser() user: UserPayload
  ): Promise<CartRuleDto> {
    return this.createUseCase.execute(user, dto)
  }

  @ApiOperation({
    summary: 'Edit a cart rule',
    description:
      'Antes de começar, tudo. Depois de começar, só nome, término, aumento de `maxUses` e de `perCustomerUses` (null remove o limite; omitido mantém). Encerrada à mão: só o nome. Estender o término de uma regra cujo prazo já passou é permitido. As regras são reconferidas sob trava: se a regra mudou enquanto isso, responde 409.',
    operationId: 'updateCartRule'
  })
  @ApiResponse({ status: 200, type: CartRuleDto })
  @ApiResponse({ status: 400, description: 'Invalid or not allowed change' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Cart rule not found' })
  @ApiResponse({
    status: 409,
    description: 'Rule changed concurrently or duplicate code'
  })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCartRuleDto
  ): Promise<CartRuleDto> {
    return this.updateUseCase.execute(id as UUID, dto)
  }

  @ApiOperation({
    summary: 'End a cart rule now',
    description:
      'Grava o encerramento (`endedAt`); a regra sai das cotações. Já encerrada (à mão ou pelo prazo) responde 409.',
    operationId: 'endCartRule'
  })
  @ApiResponse({ status: 200, type: CartRuleDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Cart rule not found' })
  @ApiResponse({ status: 409, description: 'Already ended' })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(200)
  @Post(':id/end')
  async end(@Param('id', ParseUUIDPipe) id: string): Promise<CartRuleDto> {
    return this.endUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Draft a copy of a cart rule for the form',
    description:
      'Não grava nada: devolve o rascunho com nome "… (cópia)", mesmos parâmetros, escopo e limites, e código e datas vazios, para o formulário preencher e enviar em POST /cart-rules.',
    operationId: 'duplicateCartRule'
  })
  @ApiResponse({ status: 200, type: CartRuleDraftDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Cart rule not found' })
  @CheckPolicies(new ManageCartRulePolicy())
  @HttpCode(200)
  @Post(':id/duplicate')
  async duplicate(
    @Param('id', ParseUUIDPipe) id: string
  ): Promise<CartRuleDraftDto> {
    return this.duplicateUseCase.execute(id as UUID)
  }
}
