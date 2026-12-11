import { AppConfigService } from '@/shared/config/app-config.service'
import { ConfigModule } from '@/shared/config/config.module'
import { LocationClient } from '@aws-sdk/client-location'
import { Module } from '@nestjs/common'
import { AwsGeocodingAdapter } from './aws-geocoding.adapter'
import { FixedGeocodingAdapter } from './fixed-geocoding.adapter'
import { GEOCODING_PORT, type GeocodingPort } from './geocoding.port'
import { resolveGeocodingProvider } from './geocoding-provider'

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: GEOCODING_PORT,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): GeocodingPort => {
        const provider = resolveGeocodingProvider(
          config.getGeocodingProvider(),
          config.getNodeEnv()
        )
        if (provider === 'fixed') return new FixedGeocodingAdapter()

        const placeIndexName = config.getLocationPlaceIndex()
        return new AwsGeocodingAdapter({
          placeIndexName,
          // credenciais pela cadeia padrão do SDK (papel da tarefa)
          placeSearch: placeIndexName
            ? new LocationClient({ region: config.getAwsRegion() })
            : undefined
        })
      }
    }
  ],
  exports: [GEOCODING_PORT]
})
export class GeocodingModule {}
