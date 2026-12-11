import { Module } from '@nestjs/common'
import { AnonymousFavoriteLimiter } from '@/modules/favorite/application/services/anonymous-favorite-limiter'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { PurgeStaleAnonymousFavoritesService } from '@/modules/favorite/application/services/purge-stale-anonymous-favorites.service'
import { AddMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/add-my-favorite.use-case'
import { ListMyFavoritesUseCase } from '@/modules/favorite/application/use-cases/list-my-favorites.use-case'
import { MergeFavoritesUseCase } from '@/modules/favorite/application/use-cases/merge-favorites.use-case'
import { RemoveMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/remove-my-favorite.use-case'
import { SetAnonymousFavoriteUseCase } from '@/modules/favorite/application/use-cases/set-anonymous-favorite.use-case'
import { MeFavoritesController } from '@/modules/favorite/presentation/me-favorites.controller'
import { PublicFavoritesController } from '@/modules/favorite/presentation/public-favorites.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

/** Favoritos (perfil, contador anônimo, merge) e contagem agregada para o admin. */
@Module({
  imports: [CustomerAuthModule],
  controllers: [MeFavoritesController, PublicFavoritesController],
  providers: [
    FavoriteTypeOrmRepository,
    ListMyFavoritesUseCase,
    AddMyFavoriteUseCase,
    RemoveMyFavoriteUseCase,
    MergeFavoritesUseCase,
    SetAnonymousFavoriteUseCase,
    AnonymousFavoriteLimiter,
    PurgeStaleAnonymousFavoritesService,
    FavoriteCountsService
  ],
  exports: [FavoriteCountsService]
})
export class FavoriteModule {}
