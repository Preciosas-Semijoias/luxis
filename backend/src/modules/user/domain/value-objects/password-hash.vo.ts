import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { BadRequestException } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'crypto'

// scrypt (OWASP): N=2^14, r=8, p=5 — 16 MiB por cálculo, cabe na instância.
const SCRYPT = { N: 2 ** 14, r: 8, p: 5 }
const KEY_LENGTH = 32

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, SCRYPT, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )

export class PasswordHash {
  @ApiProperty({ description: 'The hashed password of the user', type: String })
  private readonly value: string
  constructor(value: string) {
    if (!this.validate(value))
      throw new BadRequestException('Invalid password hash format')
    this.value = value
  }

  private validate(hash: string): boolean {
    // O segundo formato é o SHA-256 sem sal antigo, regravado no próximo login.
    return /^(scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}|[a-f0-9]{64})$/i.test(hash)
  }

  static async generate(password: Password): Promise<PasswordHash> {
    const salt = randomBytes(16)
    const key = await derive(password.getValue(), salt)
    return new PasswordHash(
      `scrypt$${salt.toString('hex')}$${key.toString('hex')}`
    )
  }

  async matches(password: Password): Promise<boolean> {
    if (this.needsRehash()) {
      return timingSafeEqual(
        createHash('sha256').update(password.getValue()).digest(),
        Buffer.from(this.value, 'hex')
      )
    }
    const [, salt, key] = this.value.split('$')
    return timingSafeEqual(
      await derive(password.getValue(), Buffer.from(salt, 'hex')),
      Buffer.from(key, 'hex')
    )
  }

  needsRehash(): boolean {
    return !this.value.startsWith('scrypt$')
  }

  getValue(): string {
    return this.value
  }
}
