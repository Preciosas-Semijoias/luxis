import { Throttle } from '@nestjs/throttler'
import { GetUserPageUseCase } from '@/modules/user/application/use-cases/get-user-page.use-case'
import { UserPageQueryDto } from '@/modules/user/application/dtos/user-page-query.dto'
import { UserPageResponseDto } from '@/modules/user/application/dtos/user-page-response.dto'
import { CreateUserUseCase } from '@/modules/user/application/use-cases/create-user.use-case'
import { DeleteUserUseCase } from '@/modules/user/application/use-cases/delete-user.use-case'
import { DisableUserUseCase } from '@/modules/user/application/use-cases/disable-user.use-case'
import { GetAllUserUseCase } from '@/modules/user/application/use-cases/get-all-user.use-case'
import { GetOneUserUseCase } from '@/modules/user/application/use-cases/get-one-user.use-case'
import { UpdateUserRoleUseCase } from '@/modules/user/application/use-cases/update-user-role.use-case'
import { UpdateUserUseCase } from '@/modules/user/application/use-cases/update-user.use-case'
import { GetUserProductsUseCase } from '@/modules/user/application/use-cases/get-user-products.use-case'
import { CreateUserDto } from '@/modules/user/application/dtos/create-user.dto'
import { UpdateUserRoleDto } from '@/modules/user/application/dtos/update-user-role.dto'
import { UpdateUserDto } from '@/modules/user/application/dtos/update-user.dto'
import { UserProductDto } from '@/modules/user/application/dtos/user-product.dto'
import {
  redactUserLocation,
  redactUsersLocation
} from '@/modules/user/application/user-location-privacy'
import { UpdateResellerLocationUseCase } from '@/modules/user/application/use-cases/update-reseller-location.use-case'
import { UpdateOrdersOptInUseCase } from '@/modules/user/application/use-cases/update-orders-opt-in.use-case'
import { UpdateResellerLocationDto } from '@/modules/user/application/dtos/update-reseller-location.dto'
import {
  OrdersOptInResponseDto,
  UpdateOrdersOptInDto
} from '@/modules/user/application/dtos/update-orders-opt-in.dto'
import { UpdateOrdersOptInPolicy } from '@/shared/infra/auth/policies/user/update-orders-opt-in.policy'
import { UpdateResellerLocationPolicy } from '@/shared/infra/auth/policies/user/update-reseller-location.policy'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { DeleteUserPolicy } from '@/shared/infra/auth/policies/user/delete-user.policy'
import { ReadUserPolicy } from '@/shared/infra/auth/policies/user/read-user.policy'
import { UpdateUserPolicy } from '@/shared/infra/auth/policies/user/update-sale.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  UseGuards,
  Patch,
  Delete,
  HttpCode,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { UUID } from 'crypto'
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody
} from '@nestjs/swagger'
import { User } from '@/modules/user/domain/entities/user.entity'
import { UpdateUserStatusDto } from '@/modules/user/application/dtos/update-user-status.dto'
import { UpdateUserStatusUseCase } from '@/modules/user/application/use-cases/update-user-status.use-case'
import { GetAllPendingUserUseCase } from '@/modules/user/application/use-cases/get-all-pending-user.use-case'

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('users')
export class UserController {
  constructor(
    private readonly getUserPageUseCase: GetUserPageUseCase,
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly getOneUserUseCase: GetOneUserUseCase,
    private readonly getAllUsersUseCase: GetAllUserUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly updateUserRoleUseCase: UpdateUserRoleUseCase,
    private readonly deleteUserUseCase: DeleteUserUseCase,
    private readonly disableUserUseCase: DisableUserUseCase,
    private readonly updateUserStatusUseCase: UpdateUserStatusUseCase,
    private readonly getUserProductsUseCase: GetUserProductsUseCase,
    private readonly getAllPendingUsersUseCase: GetAllPendingUserUseCase,
    private readonly updateResellerLocationUseCase: UpdateResellerLocationUseCase,
    private readonly updateOrdersOptInUseCase: UpdateOrdersOptInUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({ summary: 'Get all users', operationId: 'getAllUsers' })
  @ApiResponse({
    status: 200,
    description: 'List of users returned successfully',
    type: [User]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadUserPolicy())
  @HttpCode(200)
  @Get()
  async getAll(@CurrentUser() user: UserPayload) {
    this.logger.log(
      `Getting all users - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUsersLocation(
      await this.getAllUsersUseCase.execute(user),
      user
    )
  }

  @ApiOperation({
    summary:
      'Get a page of users (search, filters and sorting in the database)',
    operationId: 'getUsersPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page returned successfully',
    type: UserPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadUserPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: UserPageQueryDto
  ): Promise<UserPageResponseDto> {
    this.logger.log(
      `Getting users page - Requested by user ${user.id}`,
      'UserController'
    )
    const page = await this.getUserPageUseCase.execute(query, user)
    const items = redactUsersLocation(page.items, user)
    // Revendedora: só a própria linha, então totais e abas refletem só ela.
    if (items.length === page.items.length) return { ...page, items }
    return { ...page, items, total: items.length, statusCounts: {} }
  }

  @ApiOperation({
    summary: 'Get all pending users',
    operationId: 'getAllPendingUsers'
  })
  @ApiResponse({
    status: 200,
    description: 'List of pending users returned successfully',
    type: [User]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadUserPolicy())
  @HttpCode(200)
  @Get('pending')
  async getAllPending(@CurrentUser() user: UserPayload) {
    this.logger.log(
      `Getting all pending users - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUsersLocation(
      await this.getAllPendingUsersUseCase.execute(user),
      user
    )
  }

  @ApiOperation({
    summary:
      'Turn on/off receiving customer contacts from the site (own user, RESELLER only)',
    description:
      'Turning it on without coordinates is allowed, but the response carries hasLocation=false: a reseller without coordinates does not receive orders until the postal code is geocoded or an admin adjusts the location.',
    operationId: 'updateMyOrdersOptIn'
  })
  @ApiBody({ type: UpdateOrdersOptInDto })
  @ApiResponse({
    status: 200,
    description: 'Opt-in updated',
    type: OrdersOptInResponseDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Only resellers' })
  @CheckPolicies(new UpdateOrdersOptInPolicy())
  @HttpCode(200)
  @Patch('me/orders-opt-in')
  async updateMyOrdersOptIn(
    @Body() dto: UpdateOrdersOptInDto,
    @CurrentUser() user: UserPayload
  ): Promise<OrdersOptInResponseDto> {
    this.logger.log(
      `Orders opt-in set to ${dto.enabled} - Requested by user ${user.id}`,
      'UserController'
    )
    return await this.updateOrdersOptInUseCase.execute(dto, user)
  }

  @ApiOperation({
    summary: 'Adjust a reseller location (admin only)',
    operationId: 'updateResellerLocation'
  })
  @ApiParam({ name: 'id', description: 'Reseller user ID' })
  @ApiBody({ type: UpdateResellerLocationDto })
  @ApiResponse({
    status: 200,
    description: 'Location updated',
    type: User
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid coordinates or not a reseller'
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new UpdateResellerLocationPolicy())
  @HttpCode(200)
  @Patch(':id/location')
  async updateResellerLocation(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateResellerLocationDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Adjusting location of user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return await this.updateResellerLocationUseCase.execute(id, dto, user)
  }

  @ApiOperation({ summary: 'Get a specific user', operationId: 'getOneUser' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'User found successfully',
    type: User
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new ReadUserPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUserLocation(
      await this.getOneUserUseCase.execute(id, user),
      user
    )
  }

  @ApiOperation({ summary: 'Create a new user', operationId: 'createUser' })
  @ApiBody({ type: CreateUserDto })
  @ApiResponse({
    status: 201,
    description: 'User created successfully',
    type: User
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @Public()
  // Cadastro público: mesmo limite por IP das rotas de senha.
  @Throttle({
    default: {
      limit: () => Number(process.env.AUTH_THROTTLE_LIMIT) || 5,
      ttl: 60_000
    }
  })
  @HttpCode(201)
  @Post('signup')
  async create(@Body() dto: CreateUserDto) {
    this.logger.warn('Creating new user', 'UserController')
    return await this.createUserUseCase.execute(dto)
  }

  @ApiOperation({ summary: 'Update a user', operationId: 'updateUser' })
  // Quem manda a senha atual está provando quem é: mesmo limite das rotas de
  // senha, para uma sessão roubada não testar senhas por aqui.
  @Throttle({
    default: {
      limit: (context) =>
        context.switchToHttp().getRequest().body?.currentPassword
          ? Number(process.env.AUTH_THROTTLE_LIMIT) || 5
          : Number(process.env.THROTTLE_LIMIT) || 300,
      ttl: 60_000
    }
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiBody({ type: UpdateUserDto })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully',
    type: User
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new UpdateUserPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUserLocation(
      await this.updateUserUseCase.execute(id, dto, user),
      user
    )
  }

  @ApiOperation({
    summary: 'Update a user role',
    operationId: 'updateUserRole'
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'User role updated successfully',
    type: User
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new UpdateUserPolicy())
  @HttpCode(200)
  @Patch(':id/role')
  async updateRole(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating user ${id} role to ${dto.role} - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUserLocation(
      await this.updateUserRoleUseCase.execute(id, dto, user),
      user
    )
  }

  @ApiOperation({ summary: 'Delete a user', operationId: 'deleteUser' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 204, description: 'User deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @HttpCode(204)
  @CheckPolicies(new DeleteUserPolicy())
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return await this.deleteUserUseCase.execute(id)
  }

  @ApiOperation({ summary: 'Disable a user', operationId: 'disableUser' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'User disabled successfully',
    type: User
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new UpdateUserPolicy())
  @HttpCode(200)
  @Patch(':id/disable')
  async disable(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Disabling user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUserLocation(
      await this.disableUserUseCase.execute(id, user),
      user
    )
  }

  @ApiOperation({
    summary: 'Update a user status',
    operationId: 'updateUserStatus'
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiBody({ type: UpdateUserStatusDto })
  @ApiResponse({
    status: 200,
    description: 'User status updated successfully',
    type: User
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new UpdateUserPolicy())
  @HttpCode(200)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating user ${id} status to ${dto.status} - Requested by user ${user.id}`,
      'UserController'
    )
    return redactUserLocation(
      await this.updateUserStatusUseCase.execute(id, dto, user),
      user
    )
  }

  @ApiOperation({
    summary: 'Get user products',
    operationId: 'getUserProducts'
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'User products retrieved successfully',
    type: [UserProductDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @CheckPolicies(new ReadUserPolicy())
  @HttpCode(200)
  @Get(':id/products')
  async getUserProducts(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting products for user ${id} - Requested by user ${user.id}`,
      'UserController'
    )
    return await this.getUserProductsUseCase.execute(id, user)
  }
}
