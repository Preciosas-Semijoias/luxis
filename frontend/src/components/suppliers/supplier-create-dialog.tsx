import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormShell } from '@/components/form'
import type { CreateSupplierDto } from '@/hooks/use-suppliers'
import {
  SupplierFields,
  type SupplierFormValues,
  supplierSchema
} from '@/components/suppliers/supplier-form'

export function SupplierCreateDialog({
  isOpen,
  onClose,
  onCreate,
  initialName = ''
}: {
  isOpen: boolean
  onClose: () => void
  /** Só fecha quando a gravação termina; em erro fica aberto e preenchido. */
  onCreate: (dto: CreateSupplierDto) => Promise<unknown>
  initialName?: string
}) {
  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { name: initialName, phone: '' }
  })
  const { reset } = form

  useEffect(() => {
    if (isOpen) reset({ name: initialName, phone: '' })
  }, [isOpen, initialName, reset])

  return (
    <FormShell
      variant="sheet"
      open={isOpen}
      onClose={onClose}
      form={form}
      onSubmit={async (data) => {
        try {
          await onCreate(data)
        } catch {
          // O aviso de erro já é exibido pelo hook.
          return
        }
        onClose()
      }}
      title="Novo fornecedor"
      description="Preencha os detalhes do novo fornecedor."
      submitLabel="Criar fornecedor"
      cancelLabel="Cancelar"
      sections={[
        {
          id: 'supplier',
          title: 'Dados do fornecedor',
          fields: ['name', 'phone'],
          content: <SupplierFields form={form} />
        }
      ]}
    />
  )
}
