import { ConflictException } from '@nestjs/common'

/** 409 `FAVORITES_LIMIT`: o código vai em `name` (o filtro global o usa como `error`). */
export class FavoritesLimitException extends ConflictException {
  constructor() {
    super(
      'Você chegou ao limite de 100 favoritos. Remova alguma peça para salvar outra.'
    )
    this.name = 'FAVORITES_LIMIT'
  }
}

/** 409 `PROFILE_REQUIRED`: conta sem perfil ainda não guarda favoritos no servidor. */
export class FavoritesProfileRequiredException extends ConflictException {
  constructor() {
    super('Complete seu cadastro para guardar favoritos na sua conta.')
    this.name = 'PROFILE_REQUIRED'
  }
}
