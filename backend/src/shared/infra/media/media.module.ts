import { Module } from '@nestjs/common'
import { ConfigModule } from '@/shared/config/config.module'
import { MediaService } from '@/shared/infra/media/media.service'

@Module({
  imports: [ConfigModule],
  providers: [MediaService],
  exports: [MediaService]
})
export class MediaModule {}
