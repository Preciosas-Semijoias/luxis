'use client'

import { useTranslations } from 'next-intl'
import { FormFieldLayout, FormInput } from '@/components/form'

export type CodeOwner = { id?: string; name: string; code?: string }

/** Limites do servidor (`shared/domain/codes.ts`). */
export const CATEGORY_CODE = { min: 3, max: 4 }
export const MODEL_CODE = { min: 2, max: 5 }
type CodeSize = typeof MODEL_CODE

/** Só letras e números, sem acento, em maiúsculas. */
const sanitize = (value: string, max: number) =>
  value
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, max)

/** Por que a sigla não pode ser salva; `null` se pode (ou se é automática). */
export function codeProblem(
  code: string | undefined,
  size: CodeSize,
  owners: CodeOwner[]
): { kind: 'short' } | { kind: 'taken'; owner: CodeOwner } | null {
  if (!code) return null
  if (code.length < size.min) return { kind: 'short' }
  const owner = owners.find((o) => o.code === code)
  return owner ? { kind: 'taken', owner } : null
}

type CodeFieldProps = {
  /** `null` = automática: mostra e usa a sugestão. */
  value: string | null
  onChange: (value: string | null) => void
  suggestion?: string
  size: CodeSize
  /** Quem já tem sigla no mesmo grupo (sem o próprio item). */
  owners: CodeOwner[]
  /** Tag de exemplo com a sigla. */
  example: (code: string) => string
  /** Item já cadastrado: avisa que as peças existentes não mudam. */
  existing?: boolean
  label?: string
  disabled?: boolean
}

/** Sigla usada na tag das peças: sugerida pelo nome, livre para trocar. */
export function CodeField({
  value,
  onChange,
  suggestion,
  size,
  owners,
  example,
  existing,
  label,
  disabled
}: CodeFieldProps) {
  const t = useTranslations('CodeField')
  const code = value ?? suggestion ?? ''
  const problem = codeProblem(code, size, owners)
  return (
    <FormFieldLayout
      label={label ?? t('label')}
      hint={[
        code && !problem ? t('example', { tag: example(code) }) : t('hint'),
        existing ? t('existing') : ''
      ]
        .filter(Boolean)
        .join(' ')}
      error={
        problem && (
          <>
            {problem.kind === 'short'
              ? t('short', size)
              : t('taken', { code, name: problem.owner.name })}
            {suggestion && suggestion !== code && (
              <button
                type="button"
                className="ml-1 underline underline-offset-2"
                onClick={() => onChange(suggestion)}
              >
                {t('use', { code: suggestion })}
              </button>
            )}
          </>
        )
      }
    >
      {(ids) => (
        <FormInput
          {...ids}
          value={code}
          placeholder={t('placeholder')}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          className="font-mono"
          onChange={(event) => onChange(sanitize(event.target.value, size.max))}
          // Campo deixado vazio volta à sugestão.
          onBlur={() => value === '' && onChange(null)}
        />
      )}
    </FormFieldLayout>
  )
}
