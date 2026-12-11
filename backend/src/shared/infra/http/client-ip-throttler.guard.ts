import { Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerStorage
} from '@nestjs/throttler'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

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

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return this.clientIp.resolve(req)
  }
}
