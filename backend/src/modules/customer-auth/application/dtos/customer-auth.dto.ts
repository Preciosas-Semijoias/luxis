import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator'

export const PASSWORD_POLICY_MESSAGE =
  'A senha deve ter de 10 a 128 caracteres, com letra minúscula, letra maiúscula e número.'

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value

/** Junta os validadores da política de senha do user pool. */
function PasswordPolicy() {
  return function (target: object, key: string) {
    MinLength(10, { message: PASSWORD_POLICY_MESSAGE })(target, key)
    MaxLength(128, { message: PASSWORD_POLICY_MESSAGE })(target, key)
    Matches(/[a-z]/, { message: PASSWORD_POLICY_MESSAGE })(target, key)
    Matches(/[A-Z]/, { message: PASSWORD_POLICY_MESSAGE })(target, key)
    Matches(/[0-9]/, { message: PASSWORD_POLICY_MESSAGE })(target, key)
    IsString()(target, key)
  }
}

export class CustomerEmailDto {
  @ApiProperty({ example: 'cliente@example.com', maxLength: 254 })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string
}

export class CustomerSignUpDto extends CustomerEmailDto {
  @ApiProperty({
    description: PASSWORD_POLICY_MESSAGE,
    minLength: 10,
    maxLength: 128
  })
  @PasswordPolicy()
  password!: string
}

export class CustomerConfirmDto extends CustomerEmailDto {
  @ApiProperty({
    description: 'Código de 6 dígitos enviado por e-mail',
    example: '123456'
  })
  @Matches(/^\d{6}$/, { message: 'O código deve ter 6 dígitos.' })
  code!: string

  @ApiPropertyOptional({
    description:
      'Se enviada, após confirmar a conta a sessão é aberta (cookies ou corpo, conforme o cliente).',
    maxLength: 128
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password?: string
}

export class CustomerLoginDto extends CustomerEmailDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string
}

export class CustomerResetPasswordDto extends CustomerEmailDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'O código deve ter 6 dígitos.' })
  code!: string

  @ApiProperty({
    description: PASSWORD_POLICY_MESSAGE,
    minLength: 10,
    maxLength: 128
  })
  @PasswordPolicy()
  newPassword!: string
}

/** Só para clientes sem cookie (`X-Preciosas-Client: bearer`). */
export class CustomerRefreshDto {
  @ApiPropertyOptional({
    description:
      'Refresh token opaco devolvido no login (somente com X-Preciosas-Client: bearer; com cookies ele vem do cookie).'
  })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string
}

export class CustomerAcceptedMessageDto {
  @ApiProperty({ example: 'Se o e-mail puder ser usado, enviamos um código.' })
  message!: string
}

export class CustomerAuthSessionDto {
  @ApiProperty({
    description: 'Sessão aberta. `false` em confirm sem senha.'
  })
  authenticated!: boolean

  @ApiPropertyOptional({
    description: 'Só com X-Preciosas-Client: bearer (sem cookies).'
  })
  accessToken?: string

  @ApiPropertyOptional({
    description: 'Opaco; só com X-Preciosas-Client: bearer.'
  })
  refreshToken?: string

  @ApiPropertyOptional({
    description: 'Validade do access token, em segundos.'
  })
  expiresIn?: number
}

export class CustomerSessionStatusDto {
  @ApiProperty({ example: true })
  authenticated!: boolean
}
