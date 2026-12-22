import { IsNotEmpty, IsString, Matches } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

export class ResetPasswordDto {
  @ApiProperty({
    description: 'Reset password token',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
  })
  @IsString({ message: 'Token deve ser texto.' })
  @IsNotEmpty({ message: 'Token é obrigatório.' })
  token!: string

  @ApiProperty({
    description:
      'New password (must contain at least 10 characters, one uppercase, one lowercase, one number and one special character)',
    example: 'NewPassword123!',
    minLength: 10
  })
  @IsString({ message: 'Nova senha deve ser texto.' })
  @IsNotEmpty({ message: 'Nova senha é obrigatória.' })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s"'`;=\\-]).{10,}$/,
    {
      message:
        'Senha deve ter pelo menos 10 caracteres e conter 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.'
    }
  )
  newPassword!: string
}
