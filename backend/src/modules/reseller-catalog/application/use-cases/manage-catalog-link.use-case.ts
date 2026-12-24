import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable
} from '@nestjs/common'
import { normalizeWhatsapp } from '@/modules/order/domain/services/order-whatsapp'
import { CatalogLinkResponseDto } from '@/modules/reseller-catalog/application/dtos/reseller-catalog.dto'
import { generateCatalogCode } from '@/modules/reseller-catalog/domain/catalog-code'
import {
  RESELLER_CATALOG_REPOSITORY,
  ResellerCatalogRepository
} from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

/** 409 `PHONE_REQUIRED`: sem WhatsApp o pedido feito no link não chegaria a ela. */
export class PhoneRequiredException extends ConflictException {
  constructor() {
    super('Cadastre um telefone com WhatsApp para ativar o link.')
    this.name = 'PHONE_REQUIRED'
  }
}

/** A própria revendedora consulta, gera (ou troca) e desativa o seu link. */
@Injectable()
export class ManageCatalogLinkUseCase {
  constructor(
    @Inject('UserRepository') private readonly users: UserRepository,
    @Inject(RESELLER_CATALOG_REPOSITORY)
    private readonly catalogs: ResellerCatalogRepository
  ) {}

  async get(requester: UserPayload): Promise<CatalogLinkResponseDto> {
    this.assertReseller(requester)
    return { code: await this.catalogs.getCode(requester.id) }
  }

  /** Sempre gera um código novo: o anterior deixa de valer. */
  async rotate(requester: UserPayload): Promise<CatalogLinkResponseDto> {
    this.assertReseller(requester)
    const user = await this.users.findById(requester.id)
    if (!normalizeWhatsapp(user?.phone.getValue())) {
      throw new PhoneRequiredException()
    }
    const code = generateCatalogCode()
    await this.catalogs.setCode(requester.id, code)
    return { code }
  }

  async disable(requester: UserPayload): Promise<CatalogLinkResponseDto> {
    this.assertReseller(requester)
    await this.catalogs.setCode(requester.id, null)
    return { code: null }
  }

  /** O papel do payload vem do banco a cada requisição (JwtStrategy). */
  private assertReseller(requester: UserPayload): void {
    if (requester.role !== Role.RESELLER) {
      throw new ForbiddenException('Somente revendedoras usam esta opção')
    }
  }
}
