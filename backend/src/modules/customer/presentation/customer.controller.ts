import { GetCustomerPageUseCase } from '@/modules/customer/application/use-cases/get-customer-page.use-case'
import { CustomerPageQueryDto } from '@/modules/customer/application/dtos/customer-page-query.dto'
import { CustomerPageResponseDto } from '@/modules/customer/application/dtos/customer-page-response.dto'
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Patch,
  UseGuards,
  HttpCode,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { CreateCustomerDto } from '@/modules/customer/application/dtos/create-customer.dto'
import { CreateCustomerUseCase } from '@/modules/customer/application/use-cases/create-customer.use-case'
import { DeleteCustomerUseCase } from '@/modules/customer/application/use-cases/delete-customer.use-case'
import { UUID } from 'crypto'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CreateCustomerPolicy } from '@/shared/infra/auth/policies/customer/create-customer.policy'
import { ReadCustomerPolicy } from '@/shared/infra/auth/policies/customer/read-customer.policy'
import { UpdateCustomerPolicy } from '@/shared/infra/auth/policies/customer/update-customer.policy'
import { DeleteCustomerPolicy } from '@/shared/infra/auth/policies/customer/delete-customer.policy'
import { GetAllCustomerUseCase } from '@/modules/customer/application/use-cases/get-all-customer.use-case'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { GetOneCustomerUseCase } from '@/modules/customer/application/use-cases/get-one-customer.use-case'
import { UpdateCustomerUseCase } from '@/modules/customer/application/use-cases/update-customer.use-case'
import { UpdateCustomerDto } from '@/modules/customer/application/dtos/update-customer.dto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { TransferCustomerDto } from '@/modules/customer/application/dtos/transfer-customer.dto'
import { TransferCustomerUseCase } from '@/modules/customer/application/use-cases/transfer-customer.use-case'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
  ApiTags
} from '@nestjs/swagger'

@ApiTags('Customers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('customers')
export class CustomerController {
  constructor(
    private readonly getCustomerPageUseCase: GetCustomerPageUseCase,
    private readonly createCustomerUseCase: CreateCustomerUseCase,
    private readonly getAllCustomersUseCase: GetAllCustomerUseCase,
    private readonly getOneCustomerUseCase: GetOneCustomerUseCase,
    private readonly updateCustomerUseCase: UpdateCustomerUseCase,
    private readonly deleteCustomerUseCase: DeleteCustomerUseCase,
    private readonly transferCustomerUseCase: TransferCustomerUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Create a new customer',
    operationId: 'createCustomer'
  })
  @ApiBody({ type: CreateCustomerDto })
  @ApiResponse({
    status: 201,
    description: 'Customer created successfully',
    type: Customer
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateCustomerPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateCustomerDto,
    @CurrentUser() user: UserPayload
  ): Promise<Customer> {
    this.logger.warn(
      `Creating customer - Requested by user ${user.id}`,
      'CustomerController'
    )
    return await this.createCustomerUseCase.execute(dto, user)
  }

  @ApiOperation({
    summary: 'Get all customers',
    operationId: 'getAllCustomers'
  })
  @ApiResponse({
    status: 200,
    description: 'List of customers returned successfully',
    type: [Customer]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadCustomerPolicy())
  @HttpCode(200)
  @Get()
  async getAll(@CurrentUser() user: UserPayload): Promise<Customer[]> {
    this.logger.log(
      `Getting all customers - Requested by user ${user.id}`,
      'CustomerController'
    )
    return await this.getAllCustomersUseCase.execute(user)
  }

  @ApiOperation({
    summary:
      'Get a page of customers with purchase totals (search, filters and sorting in the database)',
    operationId: 'getCustomersPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page returned successfully',
    type: CustomerPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadCustomerPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: CustomerPageQueryDto
  ): Promise<CustomerPageResponseDto> {
    this.logger.log(
      `Getting customers page - Requested by user ${user.id}`,
      'CustomerController'
    )
    return await this.getCustomerPageUseCase.execute(query, user)
  }

  @ApiOperation({
    summary: 'Get a specific customer',
    description:
      'Revendedora só enxerga clientes da própria carteira: id de outra carteira responde 404, igual a id inexistente. `cpfMask` e `email` só aparecem para admin (assistente vê `cpfMask`); revendedora nunca os recebe.',
    operationId: 'getOneCustomer'
  })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiResponse({
    status: 200,
    description: 'Customer found successfully',
    type: Customer
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Customer not found' })
  @CheckPolicies(new ReadCustomerPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting customer ${id} - Requested by user ${user.id}`,
      'CustomerController'
    )
    return await this.getOneCustomerUseCase.execute(id, user)
  }

  @ApiOperation({ summary: 'Update a customer', operationId: 'updateCustomer' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiBody({ type: UpdateCustomerDto })
  @ApiResponse({
    status: 200,
    description: 'Customer updated successfully',
    type: Customer
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateCustomerPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: UserPayload
  ): Promise<Customer> {
    this.logger.warn(
      `Updating customer ${id} - Requested by user ${user.id}`,
      'CustomerController'
    )
    return await this.updateCustomerUseCase.execute(id, dto, user)
  }

  @ApiOperation({ summary: 'Delete a customer', operationId: 'deleteCustomer' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiParam({ name: 'fromResellerId', description: 'Reseller ID' })
  @ApiResponse({ status: 204, description: 'Customer deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteCustomerPolicy())
  @HttpCode(204)
  @Delete(':id/from/:fromResellerId')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Param('fromResellerId', ParseUUIDPipe) fromResellerId: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Deleting customer ${id} from reseller ${fromResellerId} - Requested by user ${user.id}`,
      'CustomerController'
    )
    await this.deleteCustomerUseCase.execute(id, fromResellerId, user)
  }

  @ApiOperation({
    summary: 'Transfer a customer',
    description:
      'Só a revendedora dona da carteira de origem. Por padrão MOVE a cliente (sai da origem e entra no destino). Com `keepInSource: true` COPIA: a cliente permanece na origem e entra no destino (a carteira é N:N).',
    operationId: 'transferCustomer'
  })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiBody({ type: TransferCustomerDto })
  @ApiResponse({
    status: 204,
    description: 'Customer transferred successfully'
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateCustomerPolicy())
  @HttpCode(204)
  @Post(':id/transfer')
  async transfer(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: TransferCustomerDto,
    @CurrentUser() user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Transferring customer ${id} to reseller ${dto.toResellerId} - Requested by user ${user.id}`,
      'CustomerController'
    )
    await this.transferCustomerUseCase.execute(id, dto, user)
  }
}
