import { Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerRequest,
  ThrottlerStorage
} from '@nestjs/throttler'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

/**
 * Todo o SSR do site sai de um IP só (o do contêiner): com o limite de um
 * visitante, qualquer um o esgotaria para todos. O limite por visitante dessas
 * páginas fica no site (site/src/proxy.ts).
 */
const SERVER_RENDER_LIMIT_FACTOR = 20

/** ThrottlerGuard que conta por IP real do cliente (ver `resolveClientIp`). */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly clientIp: ClientIpService
  ) {
    super(options, storageService, reflector)
  }

  protected handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const req = requestProps.context.switchToHttp().getRequest()
    return super.handleRequest(
      this.clientIp.isServerRender(req)
        ? {
            ...requestProps,
            limit: requestProps.limit * SERVER_RENDER_LIMIT_FACTOR
          }
        : requestProps
    )
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return this.clientIp.resolve(req)
  }
}
