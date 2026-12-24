import { Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { PassportStrategy } from '@nestjs/passport'
import { ExtractJwt, Strategy } from 'passport-jwt'
import { UUID } from 'crypto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { isCurrentTokenVersion } from '@/shared/infra/auth/jwt/token-version'
import { AppConfigService } from '@/shared/config/app-config.service'

type JwtPayload = {
  sub: UUID
  email: string
  role: Role
  status: UserStatus
  name: string
  ver?: number
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: AppConfigService,
    @Inject('UserRepository')
    private readonly userRepository: UserRepository
  ) {
    const cookieName = configService.getAuthCookieName()

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (request) => {
          const cookieHeader = request?.headers?.cookie

          if (!cookieHeader || typeof cookieHeader !== 'string') {
            return null
          }

          const cookies = cookieHeader.split(';').map((cookie) => cookie.trim())
          const tokenCookie = cookies.find((cookie) =>
            cookie.startsWith(`${cookieName}=`)
          )

          if (!tokenCookie) {
            return null
          }

          return decodeURIComponent(tokenCookie.split('=').slice(1).join('='))
        }
      ]),
      secretOrKey: configService.getJwtSecret()
    })
  }

  // O token vale por até um dia: conta desativada, excluída ou rebaixada, e
  // senha trocada depois da emissão, são conferidas no banco a cada requisição.
  async validate(payload: JwtPayload): Promise<UserPayload> {
    const user = payload.sub
      ? await this.userRepository.findById(payload.sub)
      : null
    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      !isCurrentTokenVersion(payload, user)
    ) {
      throw new UnauthorizedException('Sessão inválida. Entre novamente.')
    }
    return {
      id: payload.sub,
      email: payload.email,
      role: user.role,
      status: user.status,
      name: payload.name
    }
  }
}
