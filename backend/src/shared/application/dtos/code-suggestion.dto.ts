import { ApiProperty } from '@nestjs/swagger'

export class CodeSuggestionDto {
  @ApiProperty({
    description: 'Free code similar to the given name',
    example: 'TORCI',
    type: String
  })
  code: string
}
