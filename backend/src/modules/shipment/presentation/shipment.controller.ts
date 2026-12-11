import { GetShipmentPageUseCase } from '@/modules/shipment/application/use-cases/get-shipment-page.use-case'
import { ShipmentPageQueryDto } from '@/modules/shipment/application/dtos/shipment-page-query.dto'
import { ShipmentPageResponseDto } from '@/modules/shipment/application/dtos/shipment-page-response.dto'
import { CreateShipmentUseCase } from '@/modules/shipment/application/use-cases/create-shipment.use-case'
import { DeleteShipmentUseCase } from '@/modules/shipment/application/use-cases/delete-shipment.use-case'
import { GetOneShipmentUseCase } from '@/modules/shipment/application/use-cases/get-one-shipment.use-case'
import { UpdateShipmentUseCase } from '@/modules/shipment/application/use-cases/update-shipment.use-case'
import { UpdateStatusShipmentUseCase } from '@/modules/shipment/application/use-cases/update-status-shipment.use-case'
import { CreateShipmentDto } from '@/modules/shipment/application/dtos/create-shipment-dto'
import { UpdateShipmentDto } from '@/modules/shipment/application/dtos/update-shipment-dto'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CreateShipmentPolicy } from '@/shared/infra/auth/policies/shipment/create-shipment.policy'
import { DeleteShipmentPolicy } from '@/shared/infra/auth/policies/shipment/delete-shipment.policy'
import { ReadShipmentPolicy } from '@/shared/infra/auth/policies/shipment/read-shipment.policy'
import { UpdateShipmentPolicy } from '@/shared/infra/auth/policies/shipment/update-shipment.policy'
import {
  Controller,
  Post,
  Body,
  UseGuards,
  Param,
  Delete,
  Get,
  Patch,
  HttpCode,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { UUID } from 'crypto'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiBearerAuth
} from '@nestjs/swagger'
import { Shipment } from '@/modules/shipment/domain/entities/shipment.entity'
import { UpdateStatusShipmentDto } from '@/modules/shipment/application/dtos/update-status-shipment.dto'
import { GetShipmentDto } from '@/modules/shipment/application/dtos/get-shipment.dto'

@ApiTags('Shipments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('shipments')
export class ShipmentController {
  constructor(
    private readonly getShipmentPageUseCase: GetShipmentPageUseCase,
    private readonly createShipmentUseCase: CreateShipmentUseCase,
    private readonly deleteShipmentUseCase: DeleteShipmentUseCase,
    private readonly getOneShipmentUseCase: GetOneShipmentUseCase,
    private readonly updateShipmentUseCase: UpdateShipmentUseCase,
    private readonly updateStatusShipmentUseCase: UpdateStatusShipmentUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary:
      'Get a page of shipments (search, filters and sorting in the database)',
    operationId: 'getShipmentsPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page returned successfully',
    type: ShipmentPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadShipmentPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: ShipmentPageQueryDto
  ): Promise<ShipmentPageResponseDto> {
    this.logger.log(
      `Getting shipments page - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return await this.getShipmentPageUseCase.execute(query, user)
  }

  @ApiOperation({
    summary: 'Get a specific shipment',
    operationId: 'getOneShipment'
  })
  @ApiParam({ name: 'id', description: 'Shipment ID' })
  @ApiResponse({
    status: 200,
    description: 'Shipment found successfully',
    type: GetShipmentDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Shipment not found' })
  @CheckPolicies(new ReadShipmentPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting shipment ${id} - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return this.getOneShipmentUseCase.execute(id, user)
  }

  @ApiOperation({
    summary: 'Create a new shipment',
    operationId: 'createShipment'
  })
  @ApiBody({ type: CreateShipmentDto })
  @ApiResponse({
    status: 201,
    description: 'Shipment created successfully',
    type: Shipment
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateShipmentPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateShipmentDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Creating new shipment to reseller ${dto.resellerId} - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return this.createShipmentUseCase.execute(dto)
  }

  @ApiOperation({ summary: 'Update a shipment', operationId: 'updateShipment' })
  @ApiParam({ name: 'id', description: 'Shipment ID' })
  @ApiBody({ type: UpdateShipmentDto })
  @ApiResponse({
    status: 200,
    description: 'Shipment updated successfully',
    type: Shipment
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateShipmentPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateShipmentDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating shipment ${id} to reseller ${dto.resellerId} - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return this.updateShipmentUseCase.execute(id, dto)
  }

  @ApiOperation({
    summary: 'Update the status of a shipment',
    operationId: 'updateShipmentStatus'
  })
  @ApiParam({ name: 'id', description: 'Shipment ID' })
  @ApiBody({ type: UpdateStatusShipmentDto })
  @ApiResponse({
    status: 200,
    description: 'Shipment updated successfully',
    type: Shipment
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateShipmentPolicy())
  @HttpCode(200)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateStatusShipmentDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating status of shipment ${id} to ${dto.status} - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return this.updateStatusShipmentUseCase.execute(id, dto.status, user)
  }

  @ApiOperation({ summary: 'Delete a shipment', operationId: 'deleteShipment' })
  @ApiParam({ name: 'id', description: 'Shipment ID' })
  @ApiResponse({ status: 204, description: 'Shipment deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteShipmentPolicy())
  @HttpCode(204)
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting shipment ${id} - Requested by user ${user.id}`,
      'ShipmentController'
    )
    return this.deleteShipmentUseCase.execute(id)
  }
}
