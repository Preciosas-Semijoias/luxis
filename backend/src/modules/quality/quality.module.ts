import { forwardRef, Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AppModule } from '@/app.module'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { CancelSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/cancel-supplier-dispatch.use-case'
import { RemoveOccurrenceFromDispatchUseCase } from '@/modules/quality/application/use-cases/remove-occurrence-from-dispatch.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { GetSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/get-supplier-dispatch.use-case'
import { ListSupplierDispatchesUseCase } from '@/modules/quality/application/use-cases/list-supplier-dispatches.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchController } from '@/modules/quality/presentation/supplier-dispatch.controller'
import { QualityOccurrenceController } from '@/modules/quality/presentation/quality-occurrence.controller'
import { GetSupplierQualitySummaryUseCase } from '@/modules/quality/application/use-cases/get-supplier-quality-summary.use-case'
import { SupplierQualityController } from '@/modules/quality/presentation/supplier-quality.controller'
import { SupplierQualityTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-quality.typeorm-query.repository'
import { ItemConferenceTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-conference.typeorm-query.repository'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.repository'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity
    ]),
    forwardRef(() => AppModule)
  ],
  controllers: [
    QualityOccurrenceController,
    SupplierDispatchController,
    SupplierQualityController
  ],
  providers: [
    CustomLogger,
    AppConfigService,
    OpenQualityOccurrenceUseCase,
    CancelQualityOccurrenceUseCase,
    ListQualityOccurrencesUseCase,
    DiscardQualityOccurrenceUseCase,
    CreateSupplierDispatchUseCase,
    AddOccurrencesToDispatchUseCase,
    SendSupplierDispatchUseCase,
    ResolveDispatchItemUseCase,
    CloseSupplierDispatchUseCase,
    CancelSupplierDispatchUseCase,
    RemoveOccurrenceFromDispatchUseCase,
    GetSupplierDispatchUseCase,
    ListSupplierDispatchesUseCase,
    SupplierDispatchReader,
    GetSupplierQualitySummaryUseCase,
    {
      provide: 'ItemConferenceQueryRepository',
      useClass: ItemConferenceTypeOrmQueryRepository
    },
    {
      provide: 'SupplierQualityQueryRepository',
      useClass: SupplierQualityTypeOrmQueryRepository
    },
    {
      provide: 'SupplierDispatchRepository',
      useClass: SupplierDispatchTypeOrmRepository
    },
    {
      provide: 'QualityOccurrenceRepository',
      useClass: QualityOccurrenceTypeOrmRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class QualityModule {}
