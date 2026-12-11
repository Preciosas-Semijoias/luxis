import { Injectable } from '@nestjs/common'
import { AppConfigService } from '@/shared/config/app-config.service'
import { RequestLike, resolveClientIp } from '@/shared/infra/http/client-ip'

/** Os guards de limite de taxa obtêm o IP do cliente só por aqui. */
@Injectable()
export class ClientIpService {
  constructor(private readonly config: AppConfigService) {}

  resolve(request: RequestLike): string {
    return resolveClientIp(request, this.config.getSiteProxySecret())
  }
}
