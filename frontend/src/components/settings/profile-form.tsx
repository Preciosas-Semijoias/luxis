'use client'

import { isPersonName, personNameMessage, toPersonName } from '@/lib/name-rules'
import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Hash, Mail, MapPin, Pencil, Phone, UserRound } from 'lucide-react'
import * as z from 'zod'
import { toast } from 'sonner'
import {
  FormField,
  FormInput,
  FormRow,
  FormShell,
  FormSummary
} from '@/components/form'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useAuthStore } from '@/stores/use-auth-store'
import { apiFetch } from '@/lib/api-client'
import { apiPaths } from '@/lib/api-paths'
import type { FederativeUnit, UpdateUser, User } from '@/lib/api-types'
import { fieldHints, onlyPhoneChars, phonePattern } from '@/lib/form-guidance'

const FEDERATIVE_UNITS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO'
] as FederativeUnit[]

const profileFormSchema = z.object({
  name: z
    .string()
    .transform(toPersonName)
    .refine(isPersonName, personNameMessage),
  surname: z
    .string()
    .transform(toPersonName)
    .refine(isPersonName, personNameMessage),
  currentPassword: z.string().optional(),
  email: z.string().email({
    message: 'Email inválido.'
  }),
  phone: z.string().regex(phonePattern, {
    message:
      'Telefone inválido. Use o formato (XX) XXXXX-XXXX ou (XX) XXXX-XXXX.'
  }),
  street: z.string().min(3, { message: 'Rua inválida.' }),
  number: z.string().min(1, { message: 'Número inválido.' }),
  complement: z.string().optional(),
  neighborhood: z.string().min(2, { message: 'Bairro inválido.' }),
  city: z.string().min(2, { message: 'Cidade inválida.' }),
  state: z.string().min(2, { message: 'UF inválida.' }),
  zipCode: z.string().min(5, { message: 'CEP inválido.' }),
  country: z.string().min(2, { message: 'País inválido.' })
})

type ProfileFormValues = z.infer<typeof profileFormSchema>
type updateUserDto = UpdateUser['requestBody']['content']['application/json']

const EMPTY: ProfileFormValues = {
  name: '',
  surname: '',
  currentPassword: '',
  email: '',
  phone: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: 'SP',
  zipCode: '',
  country: ''
}

function valuesFrom(data: User | null): ProfileFormValues {
  if (!data) return EMPTY
  const address = data.residence?.address
  return {
    name: data.name?.value || '',
    surname: data.surname?.value || '',
    currentPassword: '',
    email: data.email?.value || '',
    phone: data.phone?.value || '',
    street: address?.street || '',
    number: address?.number?.toString() || '',
    complement: address?.complement || '',
    neighborhood: address?.neighborhood || '',
    city: address?.city || '',
    state: address?.federativeUnit || '',
    zipCode: address?.postalCode?.value?.toString() || '',
    country: address?.country || ''
  }
}

export function ProfileForm() {
  const [data, setData] = useState<User | null>(null)
  const { user } = useAuthStore()
  const [isOpen, setIsOpen] = useState(false)

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY
  })

  const handleSubmit = async (values: ProfileFormValues) => {
    try {
      if (!user) {
        toast.error('Usuário não encontrado.')
        return
      }
      const payload: updateUserDto = {
        name: values.name,
        surname: values.surname,
        email: values.email,
        phone: values.phone,
        currentPassword: values.currentPassword || undefined,
        street: values.street,
        number: Number(values.number),
        complement: values.complement,
        neighborhood: values.neighborhood,
        city: values.city,
        federativeUnit: values.state as FederativeUnit,
        postalCode: values.zipCode,
        country: 'Brasil'
      }
      await apiFetch(
        apiPaths.users.byId(user.id),
        {
          body: JSON.stringify(payload),
          headers: { 'Content-Type': 'application/json' }
        },
        true,
        'PATCH'
      )
      toast.success('Perfil atualizado com sucesso!')
      // Reflete o que foi salvo no resumo sem refazer a requisição.
      setData((prev) => (prev ? applyValues(prev, values) : prev))
      setIsOpen(false)
    } catch (error) {
      // A mensagem do servidor diz o que falta (ex.: a senha atual).
      toast.error(
        error instanceof Error ? error.message : 'Erro ao atualizar perfil!'
      )
    }
  }

  // Espera a sessão sair do localStorage: no primeiro render `user` ainda é
  // null e o efeito com [] nunca mais rodava (formulário vazio + toast
  // "Usuário não encontrado" falso). A rota já exige sessão.
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    const fetchUserData = async () => {
      try {
        setData(await apiFetch<User>(apiPaths.users.byId(userId), {}, true))
      } catch (_error) {
        toast.error('Erro ao carregar os dados do usuário.')
      }
    }
    fetchUserData()
  }, [userId])

  const current = valuesFrom(data)
  const [email, phone] = form.watch(['email', 'phone'])
  const contactChanged =
    !!data && (email !== current.email || phone !== current.phone)
  useEffect(() => {
    form.reset(valuesFrom(data))
  }, [data, form])

  const fullAddress = [
    [current.street, current.number].filter(Boolean).join(', '),
    current.complement,
    current.neighborhood,
    [current.city, current.state].filter(Boolean).join(' - '),
    current.zipCode
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <div className="space-y-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <CardTitle>Dados pessoais</CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:min-h-11"
              disabled={!data}
              onClick={() => setIsOpen(true)}
            >
              <Pencil data-icon="inline-start" />
              Editar perfil
            </Button>
          </CardHeader>
          <CardContent>
            <FormSummary
              items={[
                {
                  label: 'Nome',
                  value: [current.name, current.surname]
                    .filter(Boolean)
                    .join(' ')
                },
                { label: 'Email', value: current.email },
                {
                  label: 'Telefone',
                  value: current.phone ? `+55 ${current.phone}` : ''
                }
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Endereço</CardTitle>
          </CardHeader>
          <CardContent>
            <FormSummary items={[{ label: 'Endereço', value: fullAddress }]} />
          </CardContent>
        </Card>
      </div>

      <FormShell
        variant="sheet"
        open={isOpen}
        onClose={() => {
          form.reset(valuesFrom(data))
          setIsOpen(false)
        }}
        form={form}
        onSubmit={handleSubmit}
        title="Editar perfil"
        description="Atualize seus dados pessoais e o endereço."
        submitLabel="Salvar alterações"
        cancelLabel="Cancelar"
        sections={[
          {
            id: 'personal',
            title: 'Dados pessoais',
            stepLabel: 'Você',
            icon: UserRound,
            fields: ['name', 'surname', 'email', 'phone', 'currentPassword'],
            content: (
              <>
                <FormRow>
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
                        autoComplete="given-name"
                        placeholder="Seu nome"
                        maxLength={50}
                      />
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="surname"
                    label="Sobrenome"
                    hint={fieldHints.personName}
                    required
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        autoComplete="family-name"
                        placeholder="Seu sobrenome"
                        maxLength={50}
                      />
                    )}
                  />
                </FormRow>
                <FormField
                  control={form.control}
                  name="email"
                  label="Email"
                  hint={fieldHints.email}
                  required
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      icon={Mail}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="seu.email@exemplo.com"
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
                {contactChanged && (
                  <FormField
                    control={form.control}
                    name="currentPassword"
                    label="Senha atual"
                    hint="Pedida para trocar e-mail ou telefone."
                    required
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        type="password"
                        autoComplete="current-password"
                      />
                    )}
                  />
                )}
              </>
            ),
            summary: (
              <FormSummary
                items={[
                  {
                    label: 'Nome',
                    value: [
                      form.getValues('name'),
                      form.getValues('surname')
                    ].join(' ')
                  },
                  { label: 'Email', value: form.getValues('email') },
                  { label: 'Telefone', value: form.getValues('phone') }
                ]}
              />
            )
          },
          {
            id: 'address',
            title: 'Endereço',
            stepLabel: 'Endereço',
            icon: MapPin,
            fields: [
              'street',
              'number',
              'complement',
              'zipCode',
              'neighborhood',
              'city',
              'state'
            ],
            content: (
              <>
                <FormField
                  control={form.control}
                  name="zipCode"
                  label="CEP"
                  hint={fieldHints.postalCode}
                  required
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      icon={MapPin}
                      inputMode="numeric"
                      autoComplete="postal-code"
                      placeholder="01234567"
                    />
                  )}
                />
                <FormField
                  control={form.control}
                  name="street"
                  label="Rua"
                  required
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      autoComplete="address-line1"
                      placeholder="Rua"
                    />
                  )}
                />
                <FormRow>
                  <FormField
                    control={form.control}
                    name="number"
                    label="Número"
                    hint={fieldHints.addressNumber}
                    required
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        icon={Hash}
                        inputMode="numeric"
                        placeholder="Número"
                      />
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="complement"
                    label="Complemento"
                    optional
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        autoComplete="address-line2"
                        placeholder="Complemento"
                      />
                    )}
                  />
                </FormRow>
                <FormField
                  control={form.control}
                  name="neighborhood"
                  label="Bairro"
                  required
                  render={({ field }) => (
                    <FormInput {...field} placeholder="Bairro" />
                  )}
                />
                <FormRow>
                  <FormField
                    control={form.control}
                    name="city"
                    label="Cidade"
                    required
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        autoComplete="address-level2"
                        placeholder="Sua cidade"
                      />
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="state"
                    label="Estado"
                    required
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger
                          id={field.name}
                          className="h-11 w-full md:h-9"
                        >
                          <SelectValue placeholder="Selecione um estado" />
                        </SelectTrigger>
                        <SelectContent>
                          {FEDERATIVE_UNITS.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </FormRow>
              </>
            ),
            summary: (
              <FormSummary
                items={[
                  {
                    label: 'Endereço',
                    value: `${form.getValues('street')}, ${form.getValues('number')} · ${form.getValues('city')} - ${form.getValues('state')}`
                  }
                ]}
              />
            )
          }
        ]}
      />
    </>
  )
}

function applyValues(user: User, values: ProfileFormValues): User {
  return {
    ...user,
    name: { ...user.name, value: values.name },
    surname: { ...user.surname, value: values.surname },
    email: { ...user.email, value: values.email },
    phone: { ...user.phone, value: values.phone },
    residence: {
      ...user.residence,
      address: {
        ...user.residence?.address,
        street: values.street,
        number: Number(values.number),
        complement: values.complement,
        neighborhood: values.neighborhood,
        city: values.city,
        federativeUnit: values.state as FederativeUnit,
        postalCode: {
          ...user.residence?.address?.postalCode,
          value: values.zipCode
        }
      }
    }
  } as User
}
