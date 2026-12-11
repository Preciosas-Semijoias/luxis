import { forwardRef, Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AppModule } from '@/app.module'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { GetModelSupplierComparisonUseCase } from '@/modules/specs/application/use-cases/get-model-supplier-comparison.use-case'
import { OpenOutOfSpecOccurrencesUseCase } from '@/modules/specs/application/use-cases/open-out-of-spec-occurrences.use-case'
import { SpecsComparisonController } from '@/modules/specs/presentation/specs-comparison.controller'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { ItemConferenceTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-conference.typeorm-query.repository'
import { ItemPiecesTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-pieces.typeorm-query.repository'
import { DeleteModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/delete-model-supplier-spec.use-case'
import { GetBatchItemSpecsUseCase } from '@/modules/specs/application/use-cases/get-batch-item-specs.use-case'
import { ListModelSupplierSpecsUseCase } from '@/modules/specs/application/use-cases/list-model-supplier-specs.use-case'
import { SetProductMeasuredWeightUseCase } from '@/modules/specs/application/use-cases/set-product-measured-weight.use-case'
import { UpsertBatchItemSpecUseCase } from '@/modules/specs/application/use-cases/upsert-batch-item-spec.use-case'
import { UpsertModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/upsert-model-supplier-spec.use-case'
import { BatchItemSpecController } from '@/modules/specs/presentation/batch-item-spec.controller'
import { ModelSupplierSpecController } from '@/modules/specs/presentation/model-supplier-spec.controller'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { BatchItemSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/batch-item-spec.typeorm.repository'
import { ModelSupplierSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/model-supplier-spec.typeorm.repository'

@Module({
  imports: [
    TypeOrmModule.forFeature([QualityOccurrenceTypeOrmEntity]),
    forwardRef(() => AppModule)
  ],
  controllers: [
    ModelSupplierSpecController,
    BatchItemSpecController,
    SpecsComparisonController
  ],
  providers: [
    CustomLogger,
    AppConfigService,
    ListModelSupplierSpecsUseCase,
    UpsertModelSupplierSpecUseCase,
    DeleteModelSupplierSpecUseCase,
    GetBatchItemSpecsUseCase,
    UpsertBatchItemSpecUseCase,
    SetProductMeasuredWeightUseCase,
    OpenOutOfSpecOccurrencesUseCase,
    GetModelSupplierComparisonUseCase,
    OpenQualityOccurrenceUseCase,
    {
      provide: 'QualityOccurrenceRepository',
      useClass: QualityOccurrenceTypeOrmRepository
    },
    {
      provide: 'ItemPiecesQueryRepository',
      useClass: ItemPiecesTypeOrmQueryRepository
    },
    {
      provide: 'ItemConferenceQueryRepository',
      useClass: ItemConferenceTypeOrmQueryRepository
    },
    {
      provide: 'ModelSupplierSpecRepository',
      useClass: ModelSupplierSpecTypeOrmRepository
    },
    {
      provide: 'BatchItemSpecRepository',
      useClass: BatchItemSpecTypeOrmRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class SpecsModule {}
