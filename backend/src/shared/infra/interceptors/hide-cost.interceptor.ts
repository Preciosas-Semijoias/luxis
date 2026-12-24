import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile
} from '@nestjs/common'
import { map, Observable } from 'rxjs'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

/**
 * A revendedora não sabe custo. O corte é aqui, na saída, e pelo nome do campo:
 * uma rota nova que devolva a peça inteira já nasce protegida.
 */
@Injectable()
export class HideCostInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { user } = context.switchToHttp().getRequest()
    if (user?.role !== Role.RESELLER) return next.handle()

    return next.handle().pipe(
      map((body) => {
        if (typeof body !== 'object' || body instanceof StreamableFile) {
          return body
        }
        return JSON.parse(
          JSON.stringify(body, (key, value) =>
            /cost/i.test(key) ? undefined : value
          )
        )
      })
    )
  }
}
