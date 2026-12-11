import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import { UUID } from 'crypto'
import {
  AddOccurrencesToDispatchDto,
  CreateSupplierDispatchDto,
  ResolveDispatchItemDto,
  SupplierDispatchDetailDto,
  SupplierDispatchDto,
  SupplierDispatchItemDto,
  SupplierDispatchQueryDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { CancelSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/cancel-supplier-dispatch.use-case'
import { RemoveOccurrenceFromDispatchUseCase } from '@/modules/quality/application/use-cases/remove-occurrence-from-dispatch.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { GetSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/get-supplier-dispatch.use-case'
import { ListSupplierDispatchesUseCase } from '@/modules/quality/application/use-cases/list-supplier-dispatches.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@ApiTags('Quality')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('quality')
export class SupplierDispatchController {
  constructor(
    private readonly createUseCase: CreateSupplierDispatchUseCase,
    private readonly addUseCase: AddOccurrencesToDispatchUseCase,
    private readonly sendUseCase: SendSupplierDispatchUseCase,
    private readonly resolveUseCase: ResolveDispatchItemUseCase,
    private readonly closeUseCase: CloseSupplierDispatchUseCase,
    private readonly cancelUseCase: CancelSupplierDispatchUseCase,
    private readonly removeUseCase: RemoveOccurrenceFromDispatchUseCase,
    private readonly getUseCase: GetSupplierDispatchUseCase,
    private readonly listUseCase: ListSupplierDispatchesUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Create an empty dispatch to one supplier',
    operationId: 'createSupplierDispatch'
  })
  @ApiResponse({ status: 201, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 404, description: 'Supplier not found' })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatches')
  async create(
    @Body() dto: CreateSupplierDispatchDto,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Creating supplier dispatch for supplier ${dto.supplierId} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.createUseCase.execute(dto, user.id)
  }

  @ApiOperation({
    summary: 'Add open occurrences (same supplier) to an open dispatch',
    operationId: 'addOccurrencesToSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 404, description: 'Dispatch or occurrence not found' })
  @ApiResponse({
    status: 409,
    description: 'Dispatch not open, occurrence or piece in the wrong state'
  })
  @ApiResponse({
    status: 422,
    description: 'Pieces from a different supplier, or empty list'
  })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatches/:id/occurrences')
  async addOccurrences(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: AddOccurrencesToDispatchDto,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Adding ${dto.occurrenceIds?.length} occurrence(s) to dispatch ${id} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.addUseCase.execute(id, dto)
  }

  @ApiOperation({
    summary: 'Send the dispatch: pieces go to AT_SUPPLIER',
    operationId: 'sendSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 409, description: 'Dispatch not open' })
  @ApiResponse({ status: 422, description: 'Empty dispatch' })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatches/:id/send')
  async send(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Sending supplier dispatch ${id} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.sendUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Close the dispatch; undecided items stay pending at the supplier',
    operationId: 'closeSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 409, description: 'Dispatch not sent' })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatches/:id/close')
  async close(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Closing supplier dispatch ${id} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.closeUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Cancel an open dispatch (items leave, occurrences stay open)',
    operationId: 'cancelSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 404, description: 'Dispatch not found' })
  @ApiResponse({ status: 409, description: 'Dispatch not open' })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatches/:id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Cancelling supplier dispatch ${id} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.cancelUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Remove an unsent occurrence from an open dispatch',
    operationId: 'removeOccurrenceFromSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'occurrenceId', type: String })
  @ApiResponse({ status: 200, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 404, description: 'Dispatch or item not found' })
  @ApiResponse({ status: 409, description: 'Dispatch not open' })
  @CheckPolicies(new ManageQualityPolicy())
  @Delete('dispatches/:id/occurrences/:occurrenceId')
  async removeOccurrence(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Param('occurrenceId', ParseUUIDPipe) occurrenceId: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchDetailDto> {
    this.logger.warn(
      `Removing occurrence ${occurrenceId} from dispatch ${id} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.removeUseCase.execute(id, occurrenceId)
  }

  @ApiOperation({
    summary: 'Resolve one dispatch item (rebath, exchange, refund or loss)',
    operationId: 'resolveSupplierDispatchItem'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: SupplierDispatchItemDto })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({ status: 409, description: 'Item already resolved' })
  @ApiResponse({ status: 422, description: 'Invalid refund or rebath amount' })
  @CheckPolicies(new ManageQualityPolicy())
  @Post('dispatch-items/:id/resolve')
  async resolve(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: ResolveDispatchItemDto,
    @CurrentUser() user: UserPayload
  ): Promise<SupplierDispatchItemDto> {
    this.logger.warn(
      `Resolving dispatch item ${id} as ${dto.outcome} - Requested by user ${user.id}`,
      'SupplierDispatchController'
    )
    return await this.resolveUseCase.execute(id, dto)
  }

  @ApiOperation({
    summary: 'List dispatches',
    operationId: 'listSupplierDispatches'
  })
  @ApiResponse({ status: 200, type: [SupplierDispatchDto] })
  @CheckPolicies(new ManageQualityPolicy())
  @Get('dispatches')
  async list(
    @Query() query: SupplierDispatchQueryDto
  ): Promise<SupplierDispatchDto[]> {
    return await this.listUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'Get a dispatch with its items',
    operationId: 'getSupplierDispatch'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, type: SupplierDispatchDetailDto })
  @ApiResponse({ status: 404, description: 'Dispatch not found' })
  @CheckPolicies(new ManageQualityPolicy())
  @Get('dispatches/:id')
  async get(
    @Param('id', ParseUUIDPipe) id: UUID
  ): Promise<SupplierDispatchDetailDto> {
    return await this.getUseCase.execute(id)
  }
}
