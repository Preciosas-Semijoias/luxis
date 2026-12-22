import type { UseFormReturn } from 'react-hook-form'
import { Phone, UserRound } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FormField, FormInput, FormShell } from '@/components/form'
import { fieldHints, onlyPhoneChars } from '@/lib/form-guidance'
import type { CustomerFormValues } from '@/components/sales/sale-create-form'

type AddCustomerDialogProps = {
  showNewCustomerDialog: boolean
  setShowNewCustomerDialog: (show: boolean) => void
  newCustomerForm: UseFormReturn<CustomerFormValues>
  /** Só fecha quando a gravação termina; em erro fica aberto e preenchido. */
  onCreate: (values: CustomerFormValues) => Promise<unknown>
}

/** "Novo cliente" sem sair da venda: painel lateral. */
export function AddCustomerDialog({
  showNewCustomerDialog,
  setShowNewCustomerDialog,
  newCustomerForm,
  onCreate
}: AddCustomerDialogProps) {
  const t = useTranslations('AddCustomerDialog')

  return (
    <FormShell
      variant="sheet"
      open={showNewCustomerDialog}
      onClose={() => {
        setShowNewCustomerDialog(false)
        newCustomerForm.reset()
      }}
      form={newCustomerForm}
      onSubmit={async (values) => {
        try {
          await onCreate(values)
        } catch {
          // O aviso de erro já é exibido pelo hook.
          return
        }
        setShowNewCustomerDialog(false)
      }}
      title={t('title')}
      description={t('description')}
      submitLabel={t('create')}
      cancelLabel={t('cancel')}
      sections={[
        {
          id: 'customer',
          title: t('sectionTitle'),
          fields: ['name', 'phone'],
          content: (
            <>
              <FormField
                control={newCustomerForm.control}
                name="name"
                label={t('name')}
                hint={fieldHints.personName}
                required
                render={({ field }) => (
                  <FormInput
                    {...field}
                    icon={UserRound}
                    autoComplete="name"
                    placeholder={t('namePlaceholder')}
                    maxLength={80}
                  />
                )}
              />
              <FormField
                control={newCustomerForm.control}
                name="phone"
                label={t('phone')}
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
