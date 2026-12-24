import { Optional } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { AppConfigService } from '@/shared/config/app-config.service'
import { redactCatalogCode } from '@/shared/infra/logging/redact.config'

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name)

  constructor(
    private readonly appConfigService: AppConfigService,
    private readonly httpAdapterHost: HttpAdapterHost,
    @Optional() private readonly audit?: AccessAuditService
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.httpAdapterHost
    const ctx = host.switchToHttp()
    const request = ctx.getRequest()
    const response = ctx.getResponse()

    let status = HttpStatus.INTERNAL_SERVER_ERROR
    let message = 'Internal server error'
    let error = 'Internal Server Error'
    // 409 ITEMS_UNAVAILABLE: quais slugs saíram do carrinho (não é dado pessoal)
    let unavailableSlugs: string[] | undefined
    // 409 COUPON_NOT_APPLIED: a dica (pt-BR) do cupom que não valeu
    let hint: Record<string, unknown> | undefined

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const exceptionResponse = exception.getResponse()
      message =
        typeof exceptionResponse === 'string'
          ? exceptionResponse
          : exceptionResponse['message'] || exception.message
      error = exception.name
      const extra =
        typeof exceptionResponse === 'object'
          ? (exceptionResponse as Record<string, unknown>)['unavailableSlugs']
          : undefined
      if (Array.isArray(extra)) unavailableSlugs = extra.map(String)
      const extraHint =
        typeof exceptionResponse === 'object'
          ? (exceptionResponse as Record<string, unknown>)['hint']
          : undefined
      if (
        extraHint &&
        typeof extraHint === 'object' &&
        !Array.isArray(extraHint)
      )
        hint = extraHint as Record<string, unknown>
    } else if (exception instanceof Error) {
      // Erro não-HTTP (banco, SDK, bug): em produção a mensagem real não sai
      // na resposta (pode citar tabela, coluna, valor); ela vai só para o log.
      if (!this.appConfigService.isProduction()) {
        message = exception.message
        error = exception.name
      }
    }

    // Só o caminho: a query string pode carregar dado pessoal (CEP, e-mail).
    const path = String(request?.url ?? '').split('?')[0]

    const responseBody = {
      statusCode: status,
      message,
      error,
      timestamp: new Date().toISOString(),
      path,
      ...(unavailableSlugs ? { unavailableSlugs } : {}),
      ...(hint ? { hint } : {})
    }

    if (!this.appConfigService.isProduction()) {
      ;(responseBody as any)['stack'] =
        exception instanceof Error ? exception.stack : undefined
    }

    // O log leva a mensagem real mesmo quando a resposta a esconde.
    const logged =
      exception instanceof Error && !(exception instanceof HttpException)
        ? exception.message
        : message
    // A mensagem e a stack também podem citar a URL (ex.: "Cannot GET ...").
    const logMessage = redactCatalogCode(
      `Error: ${logged} - Path: ${path} - Status: ${status}`
    )
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        logMessage,
        exception instanceof Error && exception.stack
          ? redactCatalogCode(exception.stack)
          : undefined
      )
    } else {
      this.logger.warn(logMessage)
    }

    this.recordRefusal(status, request)

    httpAdapter.reply(response, responseBody, status)
  }

  /** 403 e 429 entram no histórico, com quem foi barrado quando se sabe. */
  private recordRefusal(
    status: number,
    request: {
      user?: { id: string; name?: string; role?: string }
      customer?: { sub: string }
    }
  ) {
    if (status !== 403 && status !== 429) return
    const { user, customer } = request ?? {}
    void this.audit?.record({
      action: status === 403 ? 'access.denied' : 'access.rate_limited',
      ...(user
        ? {
            actorType: 'USER',
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role
          }
        : customer
          ? { actorType: 'CUSTOMER', actorId: customer.sub }
          : {})
    })
  }
}
