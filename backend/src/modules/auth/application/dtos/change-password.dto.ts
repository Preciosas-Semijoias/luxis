import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current password', maxLength: 128 })
  @MaxLength(128, { message: 'Senha deve ter no máximo 128 caracteres.' })
  @IsString({ message: 'Senha atual deve ser texto.' })
  @IsNotEmpty({ message: 'Senha atual é obrigatória.' })
  currentPassword!: string

  @ApiProperty({
    description:
      'New password (must contain at least 10 characters, one uppercase, one lowercase, one number and one special character)',
    example: 'NewPassword123!',
    minLength: 10
  })
  @MaxLength(128, { message: 'Senha deve ter no máximo 128 caracteres.' })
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
