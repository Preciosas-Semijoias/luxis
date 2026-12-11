import { GetOwnershipTransferPageUseCase } from '@/modules/ownership-transfer/application/use-cases/get-ownership-transfer-page.use-case'
import { OwnershipTransferPageQueryDto } from '@/modules/ownership-transfer/application/dtos/ownership-transfer-page-query.dto'
import { OwnershipTransferPageResponseDto } from '@/modules/ownership-transfer/application/dtos/ownership-transfer-page-response.dto'
import { CreateOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/create-ownership-transfer.use-case'
import { DeleteOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/delete-ownership-transfer.use-case'
import { GetAllOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/get-all-ownership-transfer.use-case'
import { GetOneOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/get-one-ownership-transfer.use-case'
import { DecideOwnershipTransferItemsUseCase } from '@/modules/ownership-transfer/application/use-cases/decide-ownership-transfer-items.use-case'
import { DecideItemsDto } from '@/shared/application/dtos/item-decisions.dto'
import { ItemDecisionInput } from '@/shared/domain/decide-items'
import { ItemStatus } from '@/shared/domain/item-decision'
import { CreateOwnershipTransferDto } from '@/modules/ownership-transfer/application/dtos/create-ownership-transfer.dto'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  Controller,
  Post,
  Body,
  Delete,
  Get,
  Param,
  Patch,
  UseGuards,
  HttpCode,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { UUID } from 'crypto'
import { UpdateStatusOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/update-status-ownership-transfer.use-case'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { ReadOwnershipTransferPolicy } from '@/shared/infra/auth/policies/ownership-transfer/read-ownership-transfer.policy'
import { CreateOwnershipTransferPolicy } from '@/shared/infra/auth/policies/ownership-transfer/create-ownership-transfer.policy'
import { DeleteOwnershipTransferPolicy } from '@/shared/infra/auth/policies/ownership-transfer/delete-ownership-transfer.policy'
import { UpdateOwnershipTransferPolicy } from '@/shared/infra/auth/policies/ownership-transfer/update-ownership-transfer.policy'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import {
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiTags,
  ApiBearerAuth
} from '@nestjs/swagger'
import { OwnershipTransferWithSerialDto } from '@/modules/ownership-transfer/application/dtos/ownership-transfer-with-serial.dto'
import { OwnershipTransfer } from '@/modules/ownership-transfer/domain/entities/ownership-transfer.entity'
import { UpdateOwnershipTransferStatusDto } from '@/modules/ownership-transfer/application/dtos/update-ownership-transfer-status.dto'

@ApiTags('Ownership Transfers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('ownership-transfers')
export class OwnershipTransferController {
  constructor(
    private readonly getOwnershipTransferPageUseCase: GetOwnershipTransferPageUseCase,
    private readonly createOwnershipTransferUseCase: CreateOwnershipTransferUseCase,
    private readonly decideOwnershipTransferItemsUseCase: DecideOwnershipTransferItemsUseCase,
    private readonly getAllOwnershipTransferUseCase: GetAllOwnershipTransferUseCase,
    private readonly getOneOwnershipTransferUseCase: GetOneOwnershipTransferUseCase,
    private readonly deleteOwnershipTransferUseCase: DeleteOwnershipTransferUseCase,
    private readonly updateStatusOwnershipTransferUseCase: UpdateStatusOwnershipTransferUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Get all ownership transfers',
    operationId: 'getAllOwnershipTransfers'
  })
  @ApiResponse({
    status: 200,
    description: 'List of ownership transfers returned successfully',
    type: [OwnershipTransferWithSerialDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadOwnershipTransferPolicy())
  @HttpCode(200)
  @Get()
  async getAll(
    @CurrentUser() user: UserPayload
  ): Promise<OwnershipTransferWithSerialDto[]> {
    this.logger.log(
      `Getting all ownership transfers - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    return await this.getAllOwnershipTransferUseCase.execute(user)
  }

  @ApiOperation({
    summary:
      'Get a page of ownership transfers (search, filters and sorting in the database)',
    operationId: 'getOwnershipTransfersPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page returned successfully',
    type: OwnershipTransferPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadOwnershipTransferPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: OwnershipTransferPageQueryDto
  ): Promise<OwnershipTransferPageResponseDto> {
    this.logger.log(
      `Getting ownership-transfers page - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    return await this.getOwnershipTransferPageUseCase.execute(query, user)
  }

  @ApiOperation({
    summary: 'Get a specific ownership transfer',
    operationId: 'getOneOwnershipTransfer'
  })
  @ApiParam({ name: 'id', description: 'Ownership transfer ID' })
  @ApiResponse({
    status: 200,
    description: 'Ownership transfer found successfully',
    type: OwnershipTransferWithSerialDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Ownership transfer not found' })
  @CheckPolicies(new ReadOwnershipTransferPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting ownership transfer ${id} - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    const transfer = await this.getOneOwnershipTransferUseCase.execute(id, user)
    return (await this.getAllOwnershipTransferUseCase.enrich([transfer]))[0]
  }

  @ApiOperation({
    summary: 'Create a new ownership transfer',
    operationId: 'createOwnershipTransfer'
  })
  @ApiBody({ type: CreateOwnershipTransferDto })
  @ApiResponse({
    status: 201,
    description: 'Ownership transfer created successfully',
    type: OwnershipTransfer
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateOwnershipTransferPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateOwnershipTransferDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Creating ownership transfer - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    return await this.createOwnershipTransferUseCase.execute(dto, user)
  }

  @ApiOperation({
    summary:
      'Accept, reject or cancel pieces of a transfer (rules depend on who asks)',
    operationId: 'decideOwnershipTransferItems'
  })
  @ApiParam({ name: 'id', description: 'Ownership transfer ID' })
  @ApiBody({ type: DecideItemsDto })
  @ApiResponse({
    status: 200,
    description: 'Decisions applied',
    type: OwnershipTransferWithSerialDto
  })
  @ApiResponse({ status: 400, description: 'Invalid decision' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Ownership transfer not found' })
  @CheckPolicies(new ReadOwnershipTransferPolicy())
  @HttpCode(200)
  @Patch(':id/items')
  async decideItems(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: DecideItemsDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deciding items of ownership transfer ${id} - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    const transfer = await this.decideOwnershipTransferItemsUseCase.execute(
      id,
      dto.decisions as unknown as ItemDecisionInput[],
      user
    )
    return (await this.getAllOwnershipTransferUseCase.enrich([transfer]))[0]
  }

  @ApiOperation({
    summary: 'Cancel the whole transfer (its creator or an admin)',
    operationId: 'cancelOwnershipTransfer'
  })
  @ApiParam({ name: 'id', description: 'Ownership transfer ID' })
  @ApiResponse({
    status: 200,
    description: 'Transfer cancelled',
    type: OwnershipTransferWithSerialDto
  })
  @ApiResponse({ status: 400, description: 'Nothing left to cancel' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Ownership transfer not found' })
  @CheckPolicies(new ReadOwnershipTransferPolicy())
  @HttpCode(200)
  @Patch(':id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Cancelling ownership transfer ${id} - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    const transfer =
      await this.decideOwnershipTransferItemsUseCase.executeForAll(
        id,
        ItemStatus.CANCELLED,
        user
      )
    return (await this.getAllOwnershipTransferUseCase.enrich([transfer]))[0]
  }

  @ApiOperation({
    summary: 'Update the status of a ownership transfer',
    operationId: 'updateOwnershipTransferStatus'
  })
  @ApiParam({ name: 'id', description: 'Ownership transfer ID' })
  @ApiBody({ type: UpdateOwnershipTransferStatusDto })
  @ApiResponse({
    status: 200,
    description: 'Ownership transfer updated successfully',
    type: OwnershipTransferWithSerialDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateOwnershipTransferPolicy())
  @HttpCode(200)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateOwnershipTransferStatusDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating status of ownership transfer ${id} to ${dto.status} - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    const transfer = await this.updateStatusOwnershipTransferUseCase.execute(
      id,
      dto,
      user
    )
    return (await this.getAllOwnershipTransferUseCase.enrich([transfer]))[0]
  }

  @ApiOperation({
    summary: 'Delete a ownership transfer',
    operationId: 'deleteOwnershipTransfer'
  })
  @ApiParam({ name: 'id', description: 'Ownership transfer ID' })
  @ApiResponse({
    status: 204,
    description: 'Ownership transfer deleted successfully'
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteOwnershipTransferPolicy())
  @HttpCode(204)
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting ownership transfer ${id} - Requested by user ${user.id}`,
      'OwnershipTransferController'
    )
    return await this.deleteOwnershipTransferUseCase.execute(id)
  }
}
