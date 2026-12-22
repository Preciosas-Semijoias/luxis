'use client'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { Link, useRouter } from '@/lib/i18n/navigation'
import { toast } from 'sonner'
import { isAdminAreaRole } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { useForm } from 'react-hook-form'
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage
} from '@/components/ui/form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Mail } from 'lucide-react'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'
import { fieldHints } from '@/lib/form-guidance'

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  const t = useTranslations('Login')
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const { login, logout } = useAuthStore()

  // Acorda o backend (Render free dorme) enquanto a usuária digita.
  useEffect(() => {
    fetch('/api/backend/health', { cache: 'no-store' }).catch(() => undefined)
  }, [])

  const loginSchema = z.object({
    email: z.string().email(t('emailInvalid')),
    password: z.string().min(10, t('passwordMinLength'))
  })
  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      email: '',
      password: ''
    }
  })

  const onSubmit = async (values: { email: string; password: string }) => {
    setIsLoading(true)
    try {
      const user = await login(values)

      // Verifica se a conta está ativa
      if (user.status !== 'ACTIVE') {
        logout()
        toast.error(t('inactiveAccount'))
        setIsLoading(false)
        return
      }

      // Administradora/suporte que entrou por aqui vai direto para a área dela
      if (isAdminAreaRole(user.role)) {
        toast.success(t('successMessage'))
        router.push('/home')
        return
      }

      if (user.role !== 'RESELLER') {
        logout()
        toast.error(t('resellerOnly'))
        setIsLoading(false)
        return
      }

      toast.success(t('successMessage'))
      router.push('/my-space')
    } catch (error) {
      let errorMessage = t('authError')
      if (error instanceof Error && error.message) {
        errorMessage = error.message
      }
      toast.error(errorMessage)
      console.error('Erro de login:', error)
    } finally {
      setIsLoading(false)
    }
  }
  return (
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-2">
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
                  <div className="mt-3">
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary ring-1 ring-primary/20 ring-inset dark:bg-foreground/10 dark:text-foreground dark:ring-foreground/20">
                      {t('resellerOnlyBadge')}
                    </span>
                  </div>
                </div>
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field, fieldState }) => (
                    <FormItem>
                      <FormLabel>{t('email')}</FormLabel>
                      <FormControl>
                        <InputGroup>
                          <InputGroupAddon>
                            <Mail aria-hidden="true" />
                          </InputGroupAddon>
                          <InputGroupInput
                            {...field}
                            type="email"
                            placeholder="email@exemplo.com"
                            inputMode="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            autoComplete="username"
                            aria-label={t('email')}
                            aria-required="true"
                            disabled={isLoading}
                            onChange={(e) => {
                              field.onChange(e)
                              if (fieldState.error) {
                                form.trigger('email')
                              }
                            }}
                            onBlur={(e) => {
                              field.onBlur()
                              form.trigger('email')
                            }}
                          />
                        </InputGroup>
                      </FormControl>
                      <FormDescription>{fieldHints.email}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field, fieldState }) => (
                    <FormItem>
                      <div className="relative space-y-2">
                        <div className="flex items-center">
                          <FormLabel>{t('password')}</FormLabel>
                          <Link
                            href="/forgot-password"
                            className="ml-auto inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline md:min-h-0"
                          >
                            {t('forgotPassword')}
                          </Link>
                        </div>
                        <FormControl>
                          <InputGroup>
                            <InputGroupInput
                              {...field}
                              type={showPassword ? 'text' : 'password'}
                              placeholder={t('passwordPlaceholder')}
                              autoCapitalize="none"
                              autoCorrect="off"
                              autoComplete="current-password"
                              aria-label={t('password')}
                              aria-required="true"
                              disabled={isLoading}
                              onChange={(e) => {
                                field.onChange(e)
                                if (fieldState.error) {
                                  form.trigger('password')
                                }
                              }}
                              onBlur={(e) => {
                                field.onBlur()
                                form.trigger('password')
                              }}
                            />
                            <InputGroupAddon align="inline-end">
                              <InputGroupButton
                                size="icon-xs"
                                aria-label={t('showPassword')}
                                disabled={isLoading}
                                onClick={() => setShowPassword((v) => !v)}
                              >
                                {showPassword ? <Eye /> : <EyeOff />}
                              </InputGroupButton>
                            </InputGroupAddon>
                          </InputGroup>
                        </FormControl>
                        <FormDescription>{fieldHints.password}</FormDescription>
                        <FormMessage />
                      </div>
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full" loading={isLoading}>
                  {isLoading ? t('loading') : t('button')}
                </Button>
              </div>
              <div className="mt-2 text-center text-sm">
                {t('dontHaveAccount')}{' '}
                <a href="/sign-up" className="underline underline-offset-4">
                  {t('signUp')}
                </a>
              </div>
            </form>
            <div className="bg-muted relative hidden md:block">
              <img
                src="/preciosas-light.png"
                alt={t('title')}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover dark:brightness-[0.9]"
              />
            </div>
          </Form>
        </CardContent>
      </Card>
      <div className="text-muted-foreground *:[a]:hover:text-primary text-center text-xs text-balance *:[a]:underline *:[a]:underline-offset-4">
        {t('restrictedAreaReseller')}{' '}
        <a href="/admin-login">{t('restrictedAreaHrefReseller')}</a>.
      </div>
    </div>
  )
}
