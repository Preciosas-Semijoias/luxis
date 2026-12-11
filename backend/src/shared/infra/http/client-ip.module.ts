import { Module } from '@nestjs/common'
import { ConfigModule } from '@/shared/config/config.module'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

@Module({
  imports: [ConfigModule],
  providers: [ClientIpService],
  exports: [ClientIpService]
})
export class ClientIpModule {}
