import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Patch,
  Req,
  Res,
  UseGuards,
  UseInterceptors
} from '@nestjs/common'
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { FastifyReply, FastifyRequest } from 'fastify'
import {
  MeExportDto,
  MeProfileDto,
  MeUpdateDto
} from '@/modules/customer/application/dtos/customer-profile.dto'
import { CustomerProfileLimits } from '@/modules/customer/application/services/customer-profile-limits'
import { CustomerProfileService } from '@/modules/customer/application/services/customer-profile.service'
import { RateLimitResult } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { NoStoreInterceptor } from '@/modules/customer-auth/presentation/customer-auth.controller'
import { AuthCookieService } from '@/modules/customer-auth/presentation/auth-cookie.service'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import {
  CustomerPrincipal,
  isBearerClient
} from '@/shared/infra/auth/customer/customer-principal'
import {
  CustomerDailyLimit,
  CustomerDailyLimitGuard
} from '@/shared/infra/auth/customer/customer-daily-limit.guard'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/**
 * Perfil da cliente do site. Público para o JWT interno (`@Public`), mas só
 * abre com a sessão do Cognito (`CustomerAuthGuard`); PATCH/DELETE por cookie
 * conferem o `Origin` (`CookieOriginGuard`). Nada de id na URL: a conta é a do
 * token. Respostas nunca ficam em cache. Limites: `@Throttle` por IP, mais 5
 * tentativas de CPF por hora (conta e IP) e 3 exportações por hora por conta.
 */
@ApiTags('public')
@Public()
@UseGuards(CustomerAuthGuard, CookieOriginGuard)
@UseInterceptors(NoStoreInterceptor)
@Controller('public/v1/me')
export class CustomerProfileController {
  constructor(
    private readonly profile: CustomerProfileService,
    private readonly limits: CustomerProfileLimits,
    private readonly cookies: AuthCookieService,
    private readonly clientIp: ClientIpService
  ) {}

  @ApiOperation({
    summary: 'Perfil da conta logada (não cria nada)',
    operationId: 'getMyProfile'
  })
  @ApiResponse({ status: 200, type: MeProfileDto })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @Throttle({ default: { limit: 120, ttl: MINUTE } })
  @HttpCode(200)
  @Get()
  get(@CurrentCustomer() customer: CustomerPrincipal): Promise<MeProfileDto> {
    return this.profile.getProfile(customer)
  }

  @ApiOperation({
    summary:
      'Cria ou atualiza o perfil (nome, telefone, CEP, CPF, consentimentos)',
    operationId: 'updateMyProfile',
    description:
      'Primeira chamada: nome, telefone e `acceptTerms: true` (com `consentVersion`) são obrigatórios. ' +
      'O CPF só é aceito enquanto a conta não tem um. Qualquer conflito de cadastro ' +
      'devolve o mesmo 409 genérico.'
  })
  @ApiResponse({ status: 200, type: MeProfileDto })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @ApiResponse({
    status: 409,
    description: 'Não foi possível concluir o cadastro (mensagem genérica).'
  })
  @ApiResponse({
    status: 429,
    description:
      'Muitas tentativas (CPF, falhas de CPF ou trocas de CEP no dia).'
  })
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @UseGuards(CustomerDailyLimitGuard)
  @CustomerDailyLimit('cep-change')
  @HttpCode(200)
  @Patch()
  async update(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Body() dto: MeUpdateDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<MeProfileDto> {
    if (dto.cpf === undefined) return this.profile.updateProfile(customer, dto)

    const ip = this.clientIp.resolve(req)
    this.enforce(reply, this.limits.cpfConflictBlocked(customer.sub, ip))
    this.enforce(reply, this.limits.cpfAttempt(customer.sub, ip))
    try {
      return await this.profile.updateProfile(customer, dto)
    } catch (error) {
      // 409 de CPF: conta como falha (limite próprio por conta e por IP real).
      if (error instanceof ConflictException) {
        this.limits.recordCpfConflict(customer.sub, ip)
      }
      throw error
    }
  }

  @ApiOperation({
    summary: 'Exporta todos os dados da própria cliente (inclui o CPF)',
    operationId: 'exportMyData'
  })
  @ApiResponse({ status: 200, type: MeExportDto })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @ApiResponse({ status: 404, description: 'Sem perfil.' })
  @ApiResponse({ status: 429, description: 'No máximo 3 por hora.' })
  @Throttle({ default: { limit: 20, ttl: HOUR } })
  @HttpCode(200)
  @Get('export')
  exportData(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<MeExportDto> {
    this.enforce(reply, this.limits.exportAttempt(customer.sub))
    return this.profile.exportData(customer)
  }

  @ApiOperation({
    summary: 'Apaga a conta (Cognito) e remove/anonimiza o perfil',
    operationId: 'deleteMyAccount'
  })
  @ApiHeader({
    name: 'X-Preciosas-Client',
    required: false,
    description:
      'Use `bearer` em clientes sem cookie: o Origin não é exigido e nenhum cookie é limpo.'
  })
  @ApiResponse({ status: 204, description: 'Conta apagada (idempotente).' })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @ApiResponse({
    status: 502,
    description:
      'Falha ao apagar no provedor de identidade: nada foi alterado, repita.'
  })
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @HttpCode(204)
  @Delete()
  async remove(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.profile.deleteAccount(customer)
    if (!isBearerClient(req)) this.cookies.clear(reply)
  }

  /** 429 genérico com `Retry-After` (não revela qual limite estourou). */
  private enforce(reply: FastifyReply, result: RateLimitResult) {
    if (result.allowed) return
    reply.header('Retry-After', String(result.retryAfterSec))
    throw new HttpException(
      'Muitas tentativas. Tente novamente mais tarde.',
      HttpStatus.TOO_MANY_REQUESTS
    )
  }
}
