import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min
} from 'class-validator'

export const AUDIT_KINDS = ['CHANGE', 'ACCESS'] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]

/** Aceita `a,b` ou `a&a=b` e entrega sempre uma lista. */
const toList = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined
  const raw = Array.isArray(value) ? value : [value]
  return raw.flatMap((item) => String(item).split(',')).filter(Boolean)
}

export class AuditLogQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Página inválida.' })
  @Min(1)
  page?: number

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limite inválido.' })
  @Min(1)
  @Max(100)
  limit?: number

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({}, { message: 'Data inicial inválida.' })
  from?: string

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({}, { message: 'Data final inválida.' })
  to?: string

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @Transform(toList)
  @IsUUID(undefined, { each: true, message: 'Pessoa inválida.' })
  actorId?: string[]

  @ApiPropertyOptional({
    type: [String],
    description: 'Tabelas tocadas, ex.: products'
  })
  @IsOptional()
  @Transform(toList)
  @Matches(/^[a-z_]{1,63}$/, {
    each: true,
    message: 'Tipo de registro inválido.'
  })
  entity?: string[]

  @ApiPropertyOptional({ enum: AUDIT_KINDS })
  @IsOptional()
  @IsIn(AUDIT_KINDS)
  kind?: AuditKind
}

export class AuditChangeDto {
  @ApiProperty() entity: string
  @ApiProperty() entityId: string
  @ApiProperty({ enum: ['INSERT', 'UPDATE', 'DELETE'] })
  op: 'INSERT' | 'UPDATE' | 'DELETE'
  @ApiPropertyOptional({ type: Object, additionalProperties: true })
  before?: Record<string, unknown> | null
  @ApiPropertyOptional({ type: Object, additionalProperties: true })
  after?: Record<string, unknown> | null
}

export class AuditEntryDto {
  @ApiProperty() id: string
  @ApiProperty({ format: 'date-time' }) occurredAt: string
  @ApiProperty({ enum: AUDIT_KINDS }) kind: AuditKind
  @ApiProperty({ description: 'Evento de acesso, rota ou job' })
  action: string
  @ApiPropertyOptional() route?: string | null
  @ApiProperty({ enum: ['USER', 'CUSTOMER', 'SYSTEM', 'ANONYMOUS'] })
  actorType: 'USER' | 'CUSTOMER' | 'SYSTEM' | 'ANONYMOUS'
  @ApiPropertyOptional() actorId?: string | null
  @ApiPropertyOptional() actorName?: string | null
  @ApiPropertyOptional() actorRole?: string | null
  @ApiPropertyOptional() ip?: string | null
  @ApiPropertyOptional({ description: 'Repetições agregadas' })
  count?: number | null
  @ApiProperty({ type: [AuditChangeDto] }) changes: AuditChangeDto[]
  @ApiProperty() changeCount: number
}

export class AuditLogPageDto {
  @ApiProperty({ type: [AuditEntryDto] }) items: AuditEntryDto[]
  @ApiProperty() total: number
}
