import { cn } from '@/lib/utils'

/** CPF mascarado ("***.***.***-45") sem o desalinho dos asteriscos da Inter. */
export function CpfMask({
  value,
  className
}: {
  value: string | null | undefined
  className?: string
}) {
  if (!value) return <>—</>
  return <span className={cn('cpf-mask', className)}>{value}</span>
}
