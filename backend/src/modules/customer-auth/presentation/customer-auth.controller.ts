import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  HttpCode,
  Injectable,
  NestInterceptor,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  UseInterceptors
} from '@nestjs/common'
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { FastifyReply, FastifyRequest } from 'fastify'
import {
  CustomerAcceptedMessageDto,
  CustomerAuthSessionDto,
  CustomerConfirmDto,
  CustomerEmailDto,
  CustomerLoginDto,
  CustomerRefreshDto,
  CustomerResetPasswordDto,
  CustomerSessionStatusDto,
  CustomerSignUpDto
} from '@/modules/customer-auth/application/dtos/customer-auth.dto'
import {
  CustomerAuthService,
  MSG_FORGOT,
  MSG_RESEND,
  MSG_RESET,
  MSG_SIGN_UP,
  SessionTokens
} from '@/modules/customer-auth/application/services/customer-auth.service'
import { AuthCookieService } from '@/modules/customer-auth/presentation/auth-cookie.service'
import {
  AuthRateLimit,
  AuthRateLimitGuard,
  HOUR,
  MINUTE
} from '@/modules/customer-auth/presentation/auth-rate-limit.guard'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import {
  CUSTOMER_REFRESH_COOKIE,
  isBearerClient,
  readCookie
} from '@/shared/infra/auth/customer/customer-principal'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/** Respostas de auth nunca entram em cache de navegador ou de proxy. */
@Injectable()
export class NoStoreInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    context.switchToHttp().getResponse().header('Cache-Control', 'no-store')
    return next.handle()
  }
}

const IP_HOUR = (limit: number) => ({ default: { limit, ttl: HOUR } })
const IP_15MIN = (limit: number) => ({ default: { limit, ttl: 15 * MINUTE } })

const CLIENT_HEADER = {
  name: 'X-Preciosas-Client',
  required: false,
  description:
    'Use `bearer` em clientes sem cookie: os tokens vêm no corpo e o Origin não é exigido.'
}

/**
 * BFF do Cognito para a cliente do site. Todas as rotas são públicas para o
 * JWT interno (`@Public`), mas têm limite por IP (`@Throttle`) e por e-mail
 * (`AuthRateLimit`) e, em modo cookie, exigem `Origin` na lista do CORS.
 *
 * Limites (por rota):
 *  - sign-up / resend-code / forgot-password: 5 por e-mail por hora; 20 por IP por hora.
 *  - login: 10 por IP+e-mail em 15 min e 30 por e-mail em 15 min; 30 por IP em 15 min.
 *  - confirm / reset-password: 10 por IP+e-mail em 15 min e 30 por e-mail em 15 min; 30 por IP em 15 min.
 *  - refresh / logout: 60 por IP em 15 min.
 * Estourar: 429 genérico com `Retry-After`.
 */
@ApiTags('public')
@Public()
@UseGuards(CookieOriginGuard, AuthRateLimitGuard)
@UseInterceptors(NoStoreInterceptor)
@Controller('public/v1/auth')
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly cookies: AuthCookieService
  ) {}

  @ApiOperation({
    summary: 'Cadastra a cliente (envia o código por e-mail)',
    operationId: 'customerSignUp'
  })
  @ApiResponse({
    status: 202,
    description: 'Sempre a mesma resposta, exista ou não a conta.',
    type: CustomerAcceptedMessageDto
  })
  @ApiResponse({
    status: 400,
    description: 'Dados inválidos ou senha fora da política.'
  })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_HOUR(20))
  @AuthRateLimit({
    scope: 'sign-up',
    rules: [{ by: 'email', limit: 5, windowMs: HOUR }]
  })
  @HttpCode(202)
  @Post('sign-up')
  async signUp(
    @Body() dto: CustomerSignUpDto
  ): Promise<CustomerAcceptedMessageDto> {
    await this.auth.signUp(dto.email, dto.password)
    return { message: MSG_SIGN_UP }
  }

  @ApiOperation({
    summary: 'Confirma o e-mail com o código; com a senha, abre a sessão',
    operationId: 'customerConfirm'
  })
  @ApiHeader(CLIENT_HEADER)
  @ApiResponse({ status: 200, type: CustomerAuthSessionDto })
  @ApiResponse({ status: 400, description: 'Código inválido ou expirado.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_15MIN(30))
  @AuthRateLimit({
    scope: 'confirm',
    rules: [
      { by: 'ip-email', limit: 10, windowMs: 15 * MINUTE },
      { by: 'email', limit: 30, windowMs: 15 * MINUTE }
    ]
  })
  @HttpCode(200)
  @Post('confirm')
  async confirm(
    @Body() dto: CustomerConfirmDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CustomerAuthSessionDto> {
    const tokens = await this.auth.confirm(dto.email, dto.code, dto.password)
    if (!tokens) return { authenticated: false }
    return this.respond(req, reply, tokens)
  }

  @ApiOperation({
    summary: 'Reenvia o código de confirmação',
    operationId: 'customerResendCode'
  })
  @ApiResponse({ status: 202, type: CustomerAcceptedMessageDto })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_HOUR(20))
  @AuthRateLimit({
    scope: 'resend-code',
    rules: [{ by: 'email', limit: 5, windowMs: HOUR }]
  })
  @HttpCode(202)
  @Post('resend-code')
  async resendCode(
    @Body() dto: CustomerEmailDto
  ): Promise<CustomerAcceptedMessageDto> {
    await this.auth.resendCode(dto.email)
    return { message: MSG_RESEND }
  }

  @ApiOperation({
    summary: 'Entra com e-mail e senha',
    operationId: 'customerLogin'
  })
  @ApiHeader(CLIENT_HEADER)
  @ApiResponse({ status: 200, type: CustomerAuthSessionDto })
  @ApiResponse({
    status: 401,
    description: 'E-mail ou senha inválidos (genérico).'
  })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_15MIN(30))
  @AuthRateLimit({
    scope: 'login',
    rules: [
      { by: 'ip-email', limit: 10, windowMs: 15 * MINUTE },
      { by: 'email', limit: 30, windowMs: 15 * MINUTE }
    ]
  })
  @HttpCode(200)
  @Post('login')
  async login(
    @Body() dto: CustomerLoginDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CustomerAuthSessionDto> {
    const tokens = await this.auth.login(dto.email, dto.password)
    return this.respond(req, reply, tokens)
  }

  @ApiOperation({
    summary: 'Renova a sessão com o refresh token',
    operationId: 'customerRefresh'
  })
  @ApiHeader(CLIENT_HEADER)
  @ApiResponse({ status: 200, type: CustomerAuthSessionDto })
  @ApiResponse({ status: 401, description: 'Sessão expirada.' })
  @Throttle(IP_15MIN(60))
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @Body() dto: CustomerRefreshDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<CustomerAuthSessionDto> {
    const bearer = isBearerClient(req)
    // Cookie por padrão; o corpo só vale para clientes sem cookie.
    const composite = bearer
      ? dto.refreshToken
      : readCookie(req, CUSTOMER_REFRESH_COOKIE)
    try {
      const tokens = await this.auth.refresh(composite)
      return this.respond(req, reply, tokens)
    } catch (error) {
      if (!bearer && error instanceof UnauthorizedException) {
        this.cookies.clear(reply)
      }
      throw error
    }
  }

  @ApiOperation({
    summary: 'Sai: revoga o refresh token e limpa os cookies (idempotente)',
    operationId: 'customerLogout'
  })
  @ApiHeader(CLIENT_HEADER)
  @ApiResponse({ status: 204, description: 'Sempre, com ou sem sessão.' })
  @Throttle(IP_15MIN(60))
  @HttpCode(204)
  @Post('logout')
  async logout(
    @Body() dto: CustomerRefreshDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    const bearer = isBearerClient(req)
    const composite = bearer
      ? dto.refreshToken
      : readCookie(req, CUSTOMER_REFRESH_COOKIE)
    await this.auth.logout(composite)
    if (!bearer) this.cookies.clear(reply)
  }

  @ApiOperation({
    summary: 'Envia o código para redefinir a senha',
    operationId: 'customerForgotPassword'
  })
  @ApiResponse({
    status: 202,
    description: 'Sempre a mesma resposta, exista ou não a conta.',
    type: CustomerAcceptedMessageDto
  })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_HOUR(20))
  @AuthRateLimit({
    scope: 'forgot-password',
    rules: [{ by: 'email', limit: 5, windowMs: HOUR }]
  })
  @HttpCode(202)
  @Post('forgot-password')
  async forgotPassword(
    @Body() dto: CustomerEmailDto
  ): Promise<CustomerAcceptedMessageDto> {
    await this.auth.forgotPassword(dto.email)
    return { message: MSG_FORGOT }
  }

  @ApiOperation({
    summary: 'Redefine a senha com o código recebido por e-mail',
    operationId: 'customerResetPassword'
  })
  @ApiResponse({ status: 200, type: CustomerAcceptedMessageDto })
  @ApiResponse({
    status: 400,
    description: 'Código inválido/expirado ou senha fora da política.'
  })
  @ApiResponse({ status: 429, description: 'Muitas tentativas (Retry-After).' })
  @Throttle(IP_15MIN(30))
  @AuthRateLimit({
    scope: 'reset-password',
    rules: [
      { by: 'ip-email', limit: 10, windowMs: 15 * MINUTE },
      { by: 'email', limit: 30, windowMs: 15 * MINUTE }
    ]
  })
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(
    @Body() dto: CustomerResetPasswordDto
  ): Promise<CustomerAcceptedMessageDto> {
    await this.auth.resetPassword(dto.email, dto.code, dto.newPassword)
    return { message: MSG_RESET }
  }

  @ApiOperation({
    summary: 'Confere se há sessão de cliente válida',
    operationId: 'customerSession'
  })
  @ApiResponse({ status: 200, type: CustomerSessionStatusDto })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @Throttle({ default: { limit: 120, ttl: MINUTE } })
  @UseGuards(CustomerAuthGuard)
  @HttpCode(200)
  @Get('session')
  sessionStatus(): CustomerSessionStatusDto {
    return { authenticated: true }
  }

  // Cookies (padrão) ou tokens no corpo (X-Preciosas-Client: bearer).
  private respond(
    req: FastifyRequest,
    reply: FastifyReply,
    tokens: SessionTokens
  ): CustomerAuthSessionDto {
    if (isBearerClient(req)) return { authenticated: true, ...tokens }
    this.cookies.set(reply, tokens)
    return { authenticated: true }
  }
}
