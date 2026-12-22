'use client'

import { isPersonName, personNameMessage, toPersonName } from '@/lib/name-rules'
import { useEffect } from 'react'
import { Phone, UserRound } from 'lucide-react'
import { FormField, FormInput, FormShell } from '@/components/form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import * as z from 'zod'
import {
  GetAllCustomersResponse,
  CreateCustomerDto,
  UpdateCustomerDto
} from '@/hooks/use-customers'
import { fieldHints, onlyPhoneChars, phonePattern } from '@/lib/form-guidance'

type CustomerDialogProps = {
  customer: GetAllCustomersResponse[0] | null
  isOpen: boolean
  onClose: () => void
  onSave: (
    id: string | null,
    dto: CreateCustomerDto | UpdateCustomerDto
  ) => void
}

// Schema de validação baseado na estrutura real da API
const customerSchema = z.object({
  name: z
    .string()
    .transform(toPersonName)
    .refine(isPersonName, personNameMessage),
  phone: z.string().regex(phonePattern, 'Telefone inválido. Use DDD + número.')
})

export function CustomerDialog({
  customer,
  isOpen,
  onClose,
  onSave
}: CustomerDialogProps) {
  const isEditing = !!customer

  const form = useForm<z.infer<typeof customerSchema>>({
    resolver: zodResolver(customerSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: customer?.name.value || '',
      phone: customer?.phone.value || ''
    }
  })

  // Atualizar formulário quando o cliente mudar
  useEffect(() => {
    if (customer) {
      form.reset({
        name: customer.name.value,
        phone: customer.phone.value
      })
    } else {
      form.reset({
        name: '',
        phone: ''
      })
    }
  }, [customer, form])

  // Manipular envio do formulário
  const onSubmit = async (data: z.infer<typeof customerSchema>) => {
    onSave(customer?.id || null, data)
    form.reset()
    onClose()
  }

  const handleClose = () => {
    form.reset()
    onClose()
  }

  return (
    <FormShell
      variant="sheet"
      open={isOpen}
      onClose={handleClose}
      form={form}
      onSubmit={onSubmit}
      title={isEditing ? 'Editar cliente' : 'Novo cliente'}
      description={
        isEditing
          ? 'Edite as informações do cliente'
          : 'Preencha os dados do novo cliente'
      }
      submitLabel={isEditing ? 'Salvar alterações' : 'Criar cliente'}
      cancelLabel="Cancelar"
      sections={[
        {
          id: 'customer',
          title: 'Dados do cliente',
          fields: ['name', 'phone'],
          content: (
            <>
              <FormField
                control={form.control}
                name="name"
                label="Nome"
                hint={fieldHints.personName}
                required
                render={({ field }) => (
                  <FormInput
                    {...field}
                    icon={UserRound}
                    autoComplete="name"
                    placeholder="Nome completo do cliente"
                    maxLength={80}
                  />
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                label="Telefone"
                hint={fieldHints.phone}
                required
                render={({ field }) => (
                  <FormInput
                    {...field}
                    icon={Phone}
                    prefix="+55"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="(11) 98765-4321"
                    onChange={(e) =>
                      field.onChange(onlyPhoneChars(e.target.value))
                    }
                  />
                )}
              />
            </>
          )
        }
      ]}
    />
  )
}
