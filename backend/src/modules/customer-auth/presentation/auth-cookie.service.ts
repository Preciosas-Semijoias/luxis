import '@fastify/cookie'
import { Injectable } from '@nestjs/common'
import { FastifyReply } from 'fastify'
import { SessionTokens } from '@/modules/customer-auth/application/services/customer-auth.service'
import { AppConfigService } from '@/shared/config/app-config.service'
import {
  CUSTOMER_REFRESH_COOKIE,
  CUSTOMER_REFRESH_COOKIE_PATH,
  CUSTOMER_SESSION_COOKIE
} from '@/shared/infra/auth/customer/customer-principal'

/** Validade do cookie de refresh: o mesmo prazo do refresh token do pool (30 dias). */
export const REFRESH_COOKIE_MAX_AGE_SEC = 30 * 24 * 3600

/** Cookies da sessão da cliente: `httpOnly`, `sameSite=lax`, `secure` fora de dev/teste. */
@Injectable()
export class AuthCookieService {
  constructor(private readonly config: AppConfigService) {}

  set(reply: FastifyReply, tokens: SessionTokens): void {
    reply.setCookie(CUSTOMER_SESSION_COOKIE, tokens.accessToken, {
      ...this.base(),
      path: '/',
      maxAge: tokens.expiresIn
    })
    reply.setCookie(CUSTOMER_REFRESH_COOKIE, tokens.refreshToken, {
      ...this.base(),
      path: CUSTOMER_REFRESH_COOKIE_PATH,
      maxAge: REFRESH_COOKIE_MAX_AGE_SEC
    })
  }

  clear(reply: FastifyReply): void {
    reply.clearCookie(CUSTOMER_SESSION_COOKIE, { ...this.base(), path: '/' })
    reply.clearCookie(CUSTOMER_REFRESH_COOKIE, {
      ...this.base(),
      path: CUSTOMER_REFRESH_COOKIE_PATH
    })
  }

  private base() {
    return {
      httpOnly: true,
      secure: this.config.getCustomerCookieSecure(),
      sameSite: 'lax' as const
    }
  }
}
