import { ApiProperty } from '@nestjs/swagger'
import { IsNumber, Max, Min } from 'class-validator'

/** Ajuste manual das coordenadas da revendedora (só administração). */
export class UpdateResellerLocationDto {
  @ApiProperty({
    description: 'Latitude (Brasil: -34 a 6, até 5 casas decimais)',
    example: -23.55,
    minimum: -34,
    maximum: 6,
    type: Number
  })
  @IsNumber({ maxDecimalPlaces: 5 }, { message: 'Latitude inválida.' })
  @Min(-34, { message: 'Latitude fora do Brasil.' })
  @Max(6, { message: 'Latitude fora do Brasil.' })
  lat: number

  @ApiProperty({
    description: 'Longitude (Brasil: -74 a -28, até 5 casas decimais)',
    example: -46.63,
    minimum: -74,
    maximum: -28,
    type: Number
  })
  @IsNumber({ maxDecimalPlaces: 5 }, { message: 'Longitude inválida.' })
  @Min(-74, { message: 'Longitude fora do Brasil.' })
  @Max(-28, { message: 'Longitude fora do Brasil.' })
  lng: number
}
