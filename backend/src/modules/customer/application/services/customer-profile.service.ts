import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import {
  MeExportDto,
  MeProfileDto,
  MeUpdateDto
} from '@/modules/customer/application/dtos/customer-profile.dto'
import {
  CustomerCpfService,
  ProtectedCpf
} from '@/modules/customer/application/services/customer-cpf.service'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { ICustomerPortfolioService } from '@/modules/customer-portfolio/domain/services/customer-portfolio.interface'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import {
  COGNITO_PORT,
  CognitoPort,
  CognitoUser
} from '@/shared/infra/cognito/cognito.port'
import {
  GEOCODING_PORT,
  GeocodingPort
} from '@/shared/infra/geocoding/geocoding.port'

/**
 * Mensagem ÚNICA de qualquer conflito de cadastro (CPF de outra conta, troca de
 * CPF, vínculo recusado, corrida de gravação): quem tenta não descobre se um
 * CPF existe. Corpo e status são idênticos em todos os casos.
 */
export const PROFILE_CONFLICT_MESSAGE =
  'Não foi possível concluir o cadastro. Verifique os dados ou fale com o suporte.'

export const MSG_EMAIL_NOT_VERIFIED =
  'Confirme o e-mail da sua conta para concluir o cadastro.'

export const MSG_DELETE_FAILED =
  'Não foi possível concluir a exclusão agora. Tente novamente em instantes.'

/** Ponto de extensão da exportação (ex.: 2.8 contribui com `orders`). */
export const CUSTOMER_EXPORT_CONTRIBUTORS = 'CustomerExportContributors'
export interface ExportContributor {
  /** Chave no JSON da exportação. */
  key: string
  contribute(customerId: UUID): Promise<unknown>
}

const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: string; driverError?: { code?: string } }
  return e?.code === '23505' || e?.driverError?.code === '23505'
}

/**
 * Perfil da cliente do site (LGPD). Todas as operações são sobre a conta do
 * token (`sub`): não há id na URL, então não há IDOR. Logs só com ids.
 */
@Injectable()
export class CustomerProfileService {
  private readonly logger = new Logger(CustomerProfileService.name)

  constructor(
    @Inject('CustomerRepository')
    private readonly customers: CustomerRepository,
    private readonly cpfService: CustomerCpfService,
    @Inject(COGNITO_PORT) private readonly cognito: CognitoPort,
    @Inject(GEOCODING_PORT) private readonly geocoding: GeocodingPort,
    @Inject('CustomerPortfolioService')
    private readonly portfolio: Pick<
      ICustomerPortfolioService,
      'countPortfoliosWithCustomer'
    >,
    @Optional()
    @Inject(CUSTOMER_EXPORT_CONTRIBUTORS)
    private readonly contributors: ExportContributor[] = []
  ) {}

  /** `GET /me`. Não cria nada: sem linha, a conta aparece como perfil pendente. */
  async getProfile(principal: CustomerPrincipal): Promise<MeProfileDto> {
    const customer = await this.customers.findByCognitoSub(principal.sub)
    if (customer) return this.toProfile(customer)
    const account = await this.requireAccount(principal.sub)
    return {
      email: account.email ?? principal.email ?? '',
      status: CustomerStatus.PENDING_PROFILE,
      hasProfile: false
    }
  }

  /** `PATCH /me`: cria (ou vincula a cliente antiga) na primeira chamada e atualiza depois. */
  async updateProfile(
    principal: CustomerPrincipal,
    dto: MeUpdateDto
  ): Promise<MeProfileDto> {
    const existing = await this.customers.findByCognitoSub(principal.sub)
    let account: CognitoUser | null = null

    if (!existing) {
      // A conta precisa existir no Cognito (token de conta apagada não recria perfil).
      account = await this.requireAccount(principal.sub)
      if (!dto.name || !dto.phone) {
        throw new BadRequestException(
          'Informe nome e telefone para criar o perfil.'
        )
      }
      if (dto.acceptTerms !== true) {
        throw new BadRequestException(
          'É necessário aceitar os termos e a política de privacidade.'
        )
      }
    }

    // Validação de formato antes de qualquer consulta ao banco.
    const name = dto.name ? new Name(dto.name) : undefined
    const phone = dto.phone ? new PhoneNumber(dto.phone) : undefined

    // --- CPF ---
    let target: Customer | null = existing
    const newId = randomUUID()
    let linking = false
    let cpf: ProtectedCpf | undefined
    if (dto.cpf !== undefined) {
      const candidate = this.cpfService.fingerprint(dto.cpf) // 400 se inválido
      if (existing?.cpfHash) {
        // CPF já definido: repetir o mesmo é inofensivo; trocar exige o suporte.
        if (existing.cpfHash !== candidate.hash) throw this.conflict()
      } else {
        const holder = await this.customers.findByCpfHash(candidate.hash)
        if (holder && holder.id !== existing?.id) {
          if (!this.canLink(existing, holder, account)) throw this.conflict()
          target = holder
          linking = true
        }
        // O id da linha final entra no contexto de cifra.
        cpf = await this.cpfService.protect(
          dto.cpf,
          (target?.id ?? newId) as UUID
        )
      }
    }

    const base = target
    let accountEmail = base?.email
    if (!accountEmail) {
      // E-mail novo só entra no perfil se a conta comprovou a posse dele (dá para
      // trocá-lo direto no Cognito com o access token da própria cliente).
      account ??= await this.requireAccount(principal.sub)
      if (!account.emailVerified) {
        throw new BadRequestException(MSG_EMAIL_NOT_VERIFIED)
      }
      accountEmail = account.email
    }
    if (!accountEmail) throw new UnauthorizedException('Não autenticado')

    // --- CEP e coordenadas grosseiras (falha não bloqueia) ---
    const cep = dto.cep?.replace(/\D/g, '')
    let cepFinal = base?.cep
    let lat = base?.lat
    let lng = base?.lng
    if (cep !== undefined && cep !== base?.cep) {
      cepFinal = cep
      const coords = await this.geocode(cep)
      lat = coords?.lat
      lng = coords?.lng
    }

    // --- consentimentos ---
    const now = new Date()
    const accepting = !base?.termsAcceptedAt && dto.acceptTerms === true
    if (accepting && !dto.consentVersion) {
      throw new BadRequestException(
        'Informe a versão do texto de termos e política aceito.'
      )
    }
    const termsAcceptedAt =
      base?.termsAcceptedAt ?? (accepting ? now : undefined)
    const termsVersion = accepting ? dto.consentVersion : base?.termsVersion
    let marketingConsent = base?.marketingConsent ?? false
    let marketingConsentAt = base?.marketingConsentAt
    if (
      dto.marketingConsent !== undefined &&
      (!existing || dto.marketingConsent !== marketingConsent)
    ) {
      marketingConsent = dto.marketingConsent
      marketingConsentAt = now
    }

    const finalName = name ?? base?.name
    const finalPhone = phone ?? base?.phone
    if (!finalName || !finalPhone) {
      throw new BadRequestException('Informe nome e telefone.')
    }
    const cpfHash = cpf?.hash ?? base?.cpfHash
    const complete = !!(cepFinal && cpfHash && termsAcceptedAt)

    const customer = new Customer(base?.id ?? newId, finalName, finalPhone, {
      email: new Email(accountEmail),
      cpfHash,
      cpfCipher: cpf?.cipher ?? base?.cpfCipher,
      cpfMask: cpf?.mask ?? base?.cpfMask,
      cep: cepFinal,
      lat,
      lng,
      cognitoSub: principal.sub,
      marketingConsent,
      marketingConsentAt,
      termsAcceptedAt,
      termsVersion,
      status: complete ? CustomerStatus.ACTIVE : CustomerStatus.PENDING_PROFILE
    })

    try {
      if (base) await this.customers.update(customer)
      else await this.customers.create(customer)
    } catch (error) {
      // corrida em CPF/e-mail/sub únicos: mesmo 409 genérico
      if (isUniqueViolation(error)) throw this.conflict()
      throw error
    }
    this.logger.log(
      `Perfil ${linking ? 'vinculado' : base ? 'atualizado' : 'criado'}: cliente ${customer.id}`
    )
    return this.toProfile(customer)
  }

  /** `GET /me/export`: todos os dados da própria cliente, com o CPF decifrado. */
  async exportData(principal: CustomerPrincipal): Promise<MeExportDto> {
    const customer = await this.customers.findByCognitoSub(principal.sub)
    if (!customer) throw new NotFoundException('Perfil não encontrado')
    // Único ponto autorizado a decifrar: a exportação da própria titular.
    const cpf = await this.cpfService.decryptOwnCpf(customer.id)
    const out: MeExportDto = {
      exportedAt: new Date().toISOString(),
      profile: {
        id: customer.id,
        email: customer.email ?? '',
        name: customer.name.getValue(),
        phone: customer.phone.getValue(),
        cpf,
        cpfMask: customer.cpfMask,
        cep: customer.cep,
        status: customer.status
      },
      consents: {
        terms: {
          accepted: !!customer.termsAcceptedAt,
          acceptedAt: customer.termsAcceptedAt?.toISOString() ?? null,
          version: customer.termsVersion ?? null
        },
        marketing: {
          granted: customer.marketingConsent,
          updatedAt: customer.marketingConsentAt?.toISOString() ?? null
        }
      },
      // Pedidos da cliente (orders): preenchidos pelo ExportContributor `orders`
      // (order-export.contributor.ts); vazio se o contribuidor não estiver ligado.
      orders: [],
      // Favoritos (slugs): preenchidos pelo ExportContributor `favorites`.
      favorites: []
    }
    if (customer.lat !== undefined && customer.lng !== undefined) {
      out.approximateLocation = {
        latitude: customer.lat,
        longitude: customer.lng
      }
    }
    for (const contributor of this.contributors ?? []) {
      ;(out as unknown as Record<string, unknown>)[contributor.key] =
        await contributor.contribute(customer.id)
    }
    return out
  }

  /**
   * `DELETE /me` (ADR-4c). Ordem segura: PRIMEIRO o Cognito (a conta deixa de
   * existir e de poder entrar); só se der certo a linha é apagada/anonimizada.
   * Se o Cognito falhar nada muda no banco e a cliente repete (502). Conta que
   * já sumiu do Cognito (retentativa) não é erro. Idempotente.
   */
  async deleteAccount(principal: CustomerPrincipal): Promise<void> {
    const customer = await this.customers.findByCognitoSub(principal.sub)
    try {
      await this.cognito.adminDeleteUser(principal.sub)
    } catch (error) {
      // "usuário inexistente" chega como InvalidCredentials: já estava apagada.
      const gone =
        error instanceof CognitoError && error.code === 'InvalidCredentials'
      if (!gone) {
        this.logger.error(
          `Falha ao apagar a conta no Cognito (cliente ${customer?.id ?? 'sem perfil'})`
        )
        throw new BadGatewayException(MSG_DELETE_FAILED)
      }
    }
    if (!customer) return

    // Vendas (registro financeiro das revendedoras) ou carteira ativa: mantém a
    // linha, sem dado pessoal. Caso contrário, apaga.
    const keep =
      (await this.customers.hasSales(customer.id)) ||
      (await this.portfolio.countPortfoliosWithCustomer(customer.id)) > 0
    if (keep) await this.customers.anonymize(customer.id)
    else await this.customers.delete(customer.id)
    this.logger.log(
      `Conta apagada: cliente ${customer.id} (${keep ? 'anonimizada' : 'removida'})`
    )
  }

  // --- internos ---

  private toProfile(customer: Customer): MeProfileDto {
    return {
      email: customer.email ?? '',
      name: customer.name.getValue(),
      phone: customer.phone.getValue(),
      cpfMask: customer.cpfMask,
      cep: customer.cep,
      status: customer.status,
      marketingConsent: customer.marketingConsent,
      termsAcceptedAt: customer.termsAcceptedAt?.toISOString() ?? null,
      hasProfile: true
    }
  }

  /**
   * Só vincula uma conta NOVA (sem perfil) a uma linha antiga sem conta
   * (`LEGACY`, sem `cognito_sub` nem e-mail) e com o e-mail da conta VERIFICADO
   * (`confirmed` e `email_verified` no Cognito). Conta que já tem perfil próprio não absorve a
   * linha antiga: o suporte resolve (409 genérico).
   */
  private canLink(
    existing: Customer | null,
    holder: Customer,
    account: CognitoUser | null
  ): boolean {
    return (
      !existing &&
      !!account?.confirmed &&
      account.emailVerified &&
      holder.status === CustomerStatus.LEGACY &&
      !holder.cognitoSub &&
      !holder.email
    )
  }

  private conflict(): ConflictException {
    return new ConflictException(PROFILE_CONFLICT_MESSAGE)
  }

  /** A conta precisa existir no Cognito; 401 se foi apagada, 503 se o serviço falhou. */
  private async requireAccount(sub: string): Promise<CognitoUser> {
    let account: CognitoUser | null
    try {
      account = await this.cognito.adminGetUserBySub(sub)
    } catch {
      throw new ServiceUnavailableException(
        'Serviço indisponível. Tente novamente em instantes.'
      )
    }
    if (!account) throw new UnauthorizedException('Não autenticado')
    return account
  }

  /** CEP não achado ou serviço fora do ar: sem coordenadas, sem bloquear o cadastro. */
  private async geocode(cep: string) {
    try {
      return await this.geocoding.geocodeCep(cep)
    } catch {
      this.logger.warn(
        'Geocodificação indisponível: perfil salvo sem coordenadas'
      )
      return null
    }
  }
}
