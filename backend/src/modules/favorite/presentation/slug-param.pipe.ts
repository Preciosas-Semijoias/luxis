import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common'
import { SLUG_PATTERN } from '@/modules/favorite/application/dtos/favorite.dto'

/** Slug na URL: formato do slug de modelo (até 80). Fora disso, 400 antes de tocar no banco. */
@Injectable()
export class SlugParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      typeof value !== 'string' ||
      value.length > 80 ||
      !SLUG_PATTERN.test(value)
    ) {
      throw new BadRequestException('Endereço do modelo inválido.')
    }
    return value
  }
}
