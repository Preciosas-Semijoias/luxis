import { GetReturnPageUseCase } from '@/modules/return/application/use-cases/get-return-page.use-case'
import { ReturnPageQueryDto } from '@/modules/return/application/dtos/return-page-query.dto'
import { ReturnPageResponseDto } from '@/modules/return/application/dtos/return-page-response.dto'
import { ReturnContestationsService } from '@/modules/return/application/services/return-contestations.service'
import {
  CreateReturnContestationDto,
  ResolveReturnContestationDto,
  ReturnContestationDto
} from '@/modules/return/application/dtos/return-contestation.dto'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Query,
  Param,
  Patch,
  Post,
  UseGuards,
  ParseUUIDPipe
} from '@nestjs/common'
import { CreateReturnUseCase } from '@/modules/return/application/use-cases/create-return.use-case'
import { DeleteReturnUseCase } from '@/modules/return/application/use-cases/delete-return.use-case'
import { GetAllReturnUseCase } from '@/modules/return/application/use-cases/get-all-return.use-case'
import { GetOneReturnUseCase } from '@/modules/return/application/use-cases/get-one-return.use-case'
import { DecideReturnItemsUseCase } from '@/modules/return/application/use-cases/decide-return-items.use-case'
import { DecideItemsDto } from '@/shared/application/dtos/item-decisions.dto'
import { ItemDecisionInput } from '@/shared/domain/decide-items'
import { ItemStatus } from '@/shared/domain/item-decision'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CreateReturnPolicy } from '@/shared/infra/auth/policies/return/create-return.policy'
import { CreateReturnDto } from '@/modules/return/application/dtos/create-return-dto'
import { ReadReturnPolicy } from '@/shared/infra/auth/policies/return/read-return.policy'
import { UUID } from 'crypto'
import { UpdateReturnPolicy } from '@/shared/infra/auth/policies/return/update-return.policy'
import { DeleteReturnPolicy } from '@/shared/infra/auth/policies/return/delete-return.policy'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { UpdateReturnStatusUseCase } from '@/modules/return/application/use-cases/update-return-status.use-case'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  ApiOperation,
  ApiBody,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiBearerAuth
} from '@nestjs/swagger'
import { Return } from '@/modules/return/domain/entities/return.entity'
import { GetReturnsByResellerIdUseCase } from '@/modules/return/application/use-cases/get-returns-by-reseller-id.use-case'
import { GetAllReturnDto } from '@/modules/return/application/dtos/get-all-return.dto'
import { UpdateReturnStatusDto } from '@/modules/return/application/dtos/update-return-status.dto'

@ApiTags('Returns')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('returns')
export class ReturnController {
  constructor(
    private readonly getReturnPageUseCase: GetReturnPageUseCase,
    private readonly createReturnUseCase: CreateReturnUseCase,
    private readonly getAllReturnUseCase: GetAllReturnUseCase,
    private readonly getOneReturnUseCase: GetOneReturnUseCase,
    private readonly decideReturnItemsUseCase: DecideReturnItemsUseCase,
    private readonly deleteReturnUseCase: DeleteReturnUseCase,
    private readonly updateReturnStatusUseCase: UpdateReturnStatusUseCase,
    private readonly getReturnsByResellerIdUseCase: GetReturnsByResellerIdUseCase,
    private readonly contestations: ReturnContestationsService,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({ summary: 'Create a new return', operationId: 'createReturn' })
  @ApiBody({ type: CreateReturnDto })
  @ApiResponse({
    status: 201,
    description: 'Return created successfully',
    type: Return
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateReturnPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() input: CreateReturnDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Creating new return - Requested by user ${user.id}`,
      'ReturnController'
    )
    return await this.createReturnUseCase.execute(input, user)
  }

  @ApiOperation({ summary: 'Get all returns', operationId: 'getAllReturns' })
  @ApiResponse({
    status: 200,
    description: 'List of returns returned successfully',
    type: [GetAllReturnDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Get()
  async getAll(@CurrentUser() user: UserPayload) {
    this.logger.log(
      `Getting all returns - Requested by user ${user.id}`,
      'ReturnController'
    )
    return this.getAllReturnUseCase.execute(user)
  }

  @ApiOperation({
    summary:
      'Get a page of returns (search, filters and sorting in the database)',
    operationId: 'getReturnsPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page returned successfully',
    type: ReturnPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: ReturnPageQueryDto
  ): Promise<ReturnPageResponseDto> {
    this.logger.log(
      `Getting returns page - Requested by user ${user.id}`,
      'ReturnController'
    )
    return await this.getReturnPageUseCase.execute(query, user)
  }

  @ApiOperation({
    summary:
      'List return contestations (admin sees all; reseller sees her own)',
    operationId: 'getReturnContestations'
  })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'RESOLVED'] })
  @ApiResponse({ status: 200, type: [ReturnContestationDto] })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Get('contestations')
  async listContestations(
    @CurrentUser() user: UserPayload,
    @Query('status') status?: 'OPEN' | 'RESOLVED'
  ) {
    return await this.contestations.list(
      user,
      status === 'OPEN' || status === 'RESOLVED' ? status : undefined
    )
  }

  @ApiOperation({
    summary: 'Get a specific return',
    operationId: 'getOneReturn'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiResponse({
    status: 200,
    description: 'Return found successfully',
    type: GetAllReturnDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Return not found' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting return ${id} - Requested by user ${user.id}`,
      'ReturnController'
    )
    return this.getOneReturnUseCase.execute(id, user)
  }

  @ApiOperation({
    summary:
      'Accept, reject or cancel pieces of a return (rules depend on who asks)',
    operationId: 'decideReturnItems'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiBody({ type: DecideItemsDto })
  @ApiResponse({
    status: 200,
    description: 'Decisions applied',
    type: GetAllReturnDto
  })
  @ApiResponse({ status: 400, description: 'Invalid decision' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Return not found' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Patch(':id/items')
  async decideItems(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: DecideItemsDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deciding items of return ${id} - Requested by user ${user.id}`,
      'ReturnController'
    )
    const returnEntity = await this.decideReturnItemsUseCase.execute(
      id,
      dto.decisions as unknown as ItemDecisionInput[],
      user
    )
    return (await this.getAllReturnUseCase.enrich([returnEntity]))[0]
  }

  @ApiOperation({
    summary: 'Cancel the whole return (its creator or an admin)',
    operationId: 'cancelReturn'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiResponse({
    status: 200,
    description: 'Return cancelled',
    type: GetAllReturnDto
  })
  @ApiResponse({ status: 400, description: 'Nothing left to cancel' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Return not found' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Patch(':id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Cancelling return ${id} - Requested by user ${user.id}`,
      'ReturnController'
    )
    const returnEntity = await this.decideReturnItemsUseCase.executeForAll(
      id,
      ItemStatus.CANCELLED,
      user
    )
    return (await this.getAllReturnUseCase.enrich([returnEntity]))[0]
  }

  @ApiOperation({
    summary: 'Update the status of a return',
    operationId: 'updateReturnStatus'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiBody({ type: UpdateReturnStatusDto })
  @ApiResponse({
    status: 200,
    description: 'Return updated successfully',
    type: GetAllReturnDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateReturnPolicy())
  @HttpCode(200)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateReturnStatusDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating return status ${dto.status} - Requested by user ${user.id}`,
      'ReturnController'
    )
    const returnEntity = await this.updateReturnStatusUseCase.execute(
      id,
      dto.status,
      user
    )
    return (await this.getAllReturnUseCase.enrich([returnEntity]))[0]
  }

  @ApiOperation({
    summary: 'Delete a return',
    operationId: 'deleteReturn'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiResponse({
    status: 204,
    description: 'Return deleted successfully',
    type: Return
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteReturnPolicy())
  @HttpCode(204)
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting return ${id} - Requested by user ${user.id}`,
      'ReturnController'
    )
    return await this.deleteReturnUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Get returns by reseller ID',
    operationId: 'getReturnsByResellerId'
  })
  @ApiParam({ name: 'resellerId', description: 'Reseller ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns for the reseller returned successfully',
    type: [Return]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Reseller not found' })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Get('reseller/:resellerId')
  async getReturnsByResellerId(
    @CurrentUser() user: UserPayload,
    @Param('resellerId', ParseUUIDPipe) resellerId: UUID
  ) {
    this.logger.log(
      `Getting returns for reseller ${resellerId} - Requested by user ${user.id}`,
      'ReturnController'
    )
    return await this.getReturnsByResellerIdUseCase.execute(user, resellerId)
  }

  @ApiOperation({
    summary: 'Contest a finished return (reseller of the return only)',
    operationId: 'createReturnContestation'
  })
  @ApiParam({ name: 'id', description: 'Return ID' })
  @ApiBody({ type: CreateReturnContestationDto })
  @ApiResponse({ status: 201, type: ReturnContestationDto })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(201)
  @Post(':id/contestations')
  async contest(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() input: CreateReturnContestationDto,
    @CurrentUser() user: UserPayload
  ) {
    return await this.contestations.create(id, input.reason, user)
  }

  @ApiOperation({
    summary: 'Resolve a return contestation (admin only)',
    operationId: 'resolveReturnContestation'
  })
  @ApiParam({ name: 'id', description: 'Contestation ID' })
  @ApiBody({ type: ResolveReturnContestationDto })
  @ApiResponse({ status: 200, type: ReturnContestationDto })
  @CheckPolicies(new ReadReturnPolicy())
  @HttpCode(200)
  @Patch('contestations/:id/resolve')
  async resolveContestation(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() input: ResolveReturnContestationDto,
    @CurrentUser() user: UserPayload
  ) {
    return await this.contestations.resolve(id, input.note, user)
  }
}
