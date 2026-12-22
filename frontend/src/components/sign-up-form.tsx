'use client'
import { isPersonName, personNameMessage, toPersonName } from '@/lib/name-rules'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { useRouter } from '@/lib/i18n/navigation'
import { useForm } from 'react-hook-form'
import { Form } from '@/components/ui/form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { NameFields } from '@/components/sign-up/name-fields'
import { EmailField } from '@/components/sign-up/email-field'
import { PhoneField } from '@/components/sign-up/phone-field'
import { AddressFields } from '@/components/sign-up/address-fields'
import { CepField } from '@/components/sign-up/cep-field'
import { PasswordFields } from '@/components/sign-up/password-fields'
import { federativeUnits } from '@/components/sign-up/enums'
import { useCreateUser, CreateUserDto } from '@/hooks/use-users'
import { Country, FederativeUnit } from '@/lib/api-types'
import { useQueryClient } from '@tanstack/react-query'

export function SignUpForm({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  const formSchema = z
    .object({
      name: z
        .string()
        .transform(toPersonName)
        .refine(isPersonName, personNameMessage),
      surname: z
        .string()
        .transform(toPersonName)
        .refine(isPersonName, personNameMessage),
      email: z.string().email({
        message: 'Email inválido.'
      }),
      phone: z
        .string()
        .regex(/^(\(?[0-9]{2}\)?)?\s?([0-9]{4,5})-?\s?([0-9]{4})$/, {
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
      country: z.string().min(2, { message: 'País inválido.' }),
      password: z
        .string()
        .regex(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s"'`;=\\-]).{10,}$/,
          {
            message:
              'A senha deve ter pelo menos 10 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.'
          }
        )
        .min(10, {
          message: 'A senha deve ter pelo menos 10 caracteres.'
        }),
      confirmPassword: z
        .string()
        .regex(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s"'`;=\\-]).{10,}$/,
          {
            message:
              'A senha deve ter pelo menos 10 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.'
          }
        )
        .min(10, {
          message: 'A senha deve ter pelo menos 10 caracteres.'
        })
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: 'As senhas não coincidem.',
      path: ['confirmPassword']
    })

  type formValues = z.infer<typeof formSchema>
  const t = useTranslations('SignUp')
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  const [step, setStep] = useState(0)
  const queryClient = useQueryClient()
  const { mutate: createUser } = useCreateUser(queryClient)

  const form = useForm<formValues>({
    resolver: zodResolver(formSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      surname: '',
      email: '',
      phone: '',
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: 'SP' as FederativeUnit,
      zipCode: '',
      country: 'BRAZIL' as Country,
      password: '',
      confirmPassword: ''
    }
  })

  const onSubmit = (values: formValues) => {
    setIsLoading(true)
    const payload: CreateUserDto = {
      name: values.name,
      surname: values.surname,
      email: values.email,
      phone: values.phone,
      street: values.street,
      number: Number(values.number),
      complement: values.complement || '',
      neighborhood: values.neighborhood,
      city: values.city,
      federativeUnit: values.state as FederativeUnit,
      postalCode: values.zipCode,
      country: values.country as Country,
      password: values.password
    }
    createUser(payload, {
      onSuccess: () => {
        router.push('/login')
      },
      onError: () => {
        setIsLoading(false)
      }
    })
  }

  const goTo = (next: number) => {
    setStep(next)
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLInputElement>(
          `[data-step="${next}"] input:not([type=hidden])`
        )
        ?.focus()
    })
  }
  const stepKeys = ['personal', 'address', 'security'] as const
  const stepFields: Array<Array<keyof formValues>> = [
    ['name', 'surname', 'email', 'phone'],
    [
      'street',
      'number',
      'complement',
      'neighborhood',
      'city',
      'state',
      'zipCode',
      'country'
    ],
    ['password', 'confirmPassword']
  ]

  return (
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-1">
          <Form {...form}>
            <form
              className="p-6 md:p-8"
              onSubmit={form.handleSubmit(onSubmit)}
              noValidate
            >
              <div className="flex flex-col gap-6">
                <div className="flex flex-col items-center text-center">
                  <h1 className="text-2xl font-bold">{t('title')}</h1>
                  <p className="text-muted-foreground text-balance">
                    {t('description')}
                  </p>
                  <ol
                    className="mt-5 flex w-full items-center justify-center gap-2"
                    aria-label={`${t('step')} ${step + 1} ${t('of')} 3`}
                  >
                    {stepKeys.map((key, idx) => (
                      <li
                        key={key}
                        aria-current={idx === step ? 'step' : undefined}
                        className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                      >
                        <span
                          className={cn(
                            'h-1.5 w-full rounded-full transition-colors',
                            idx <= step
                              ? 'bg-primary'
                              : 'bg-muted-foreground/30'
                          )}
                        />
                        <span
                          className={cn(
                            'truncate text-xs',
                            idx === step
                              ? 'text-foreground font-medium'
                              : 'text-muted-foreground'
                          )}
                        >
                          {t(`steps.${key}`)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div
                  data-step={0}
                  style={{ display: step === 0 ? 'block' : 'none' }}
                >
                  <NameFields form={form} isLoading={isLoading} t={t} />
                  <EmailField form={form} isLoading={isLoading} t={t} />
                  <PhoneField form={form} isLoading={isLoading} t={t} />
                </div>
                <div
                  data-step={1}
                  style={{ display: step === 1 ? 'block' : 'none' }}
                >
                  <AddressFields
                    form={form}
                    isLoading={isLoading}
                    t={t}
                    federativeUnits={[...federativeUnits] as FederativeUnit[]}
                  />
                  <CepField form={form} isLoading={isLoading} t={t} />
                </div>
                <div
                  data-step={2}
                  style={{ display: step === 2 ? 'block' : 'none' }}
                >
                  <PasswordFields form={form} isLoading={isLoading} t={t} />
                </div>
                {/* Navigation buttons */}
                <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row">
                  {step > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 sm:h-9 sm:flex-1"
                      onClick={() => goTo(step - 1)}
                      disabled={isLoading}
                    >
                      {t('back')}
                    </Button>
                  )}
                  {step < 2 ? (
                    <Button
                      type="button"
                      className="h-11 sm:h-9 sm:flex-1"
                      onClick={async () => {
                        const valid = await form.trigger(stepFields[step])
                        if (valid) goTo(step + 1)
                      }}
                      disabled={isLoading}
                    >
                      {t('next')}
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      className="h-11 sm:h-9 sm:flex-1"
                      loading={isLoading}
                    >
                      {isLoading ? t('loading') : t('signUp')}
                    </Button>
                  )}
                </div>
                <div className="text-center text-sm">
                  {t('haveAccount')}{' '}
                  <a href="/login" className="underline underline-offset-4">
                    {t('login')}
                  </a>
                </div>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  )
}
