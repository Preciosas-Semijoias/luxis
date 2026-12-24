'use client'

import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { type Control, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import * as z from 'zod'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormDescription,
  FormMessage
} from '@/components/ui/form'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toast } from 'sonner'
import { Eye, EyeOff, Key } from 'lucide-react'
import { useAuthStore } from '@/stores/use-auth-store'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'
import { fieldHints } from '@/lib/form-guidance'

const PASSWORD_RULE =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s"'`;=\\-]).{10,}$/

type PasswordFormValues = {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

function passwordSchema(t: (key: string) => string) {
  const strong = z.string().regex(PASSWORD_RULE, { message: t('weak') })
  return z
    .object({
      currentPassword: z.string().min(1, { message: t('currentRequired') }),
      newPassword: strong,
      confirmPassword: strong
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: t('mismatch'),
      path: ['confirmPassword']
    })
}

function PasswordField({
  control,
  name,
  label,
  placeholder,
  autoComplete,
  description
}: {
  control: Control<PasswordFormValues>
  name: keyof PasswordFormValues
  label: string
  placeholder: string
  autoComplete: 'current-password' | 'new-password'
  description?: string
}) {
  const t = useTranslations('Security')
  const [show, setShow] = useState(false)

  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <InputGroup>
            <FormControl>
              <InputGroupInput
                type={show ? 'text' : 'password'}
                placeholder={placeholder}
                autoComplete={autoComplete}
                {...field}
              />
            </FormControl>
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={t(show ? 'hide' : 'show')}
                onClick={() => setShow((v) => !v)}
              >
                {show ? <Eye /> : <EyeOff />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function SecurityForm() {
  const t = useTranslations('Security')
  const [showPasswordForm, setShowPasswordForm] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const { changePassword, user } = useAuthStore()
  const schema = useMemo(() => passwordSchema(t), [t])

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    },
    mode: 'onChange'
  })

  const close = () => {
    passwordForm.reset()
    setShowPasswordForm(false)
  }

  const handlePasswordSubmit = (values: PasswordFormValues) => {
    setIsLoading(true)
    if (!user) {
      toast.error(t('userNotFound'))
      setIsLoading(false)
      return
    }
    changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword
    })
      .then(() => {
        toast.success(t('success'))
        close()
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : t('unknownError'))
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Key className="text-primary size-4" />
          {t('title')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!showPasswordForm ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-muted-foreground text-sm">{t('intro')}</p>
            </div>
            <Button
              onClick={() => setShowPasswordForm(true)}
              className="w-full sm:w-auto"
            >
              {t('open')}
            </Button>
          </div>
        ) : (
          <Form {...passwordForm}>
            <form
              onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)}
              className="space-y-4"
            >
              <PasswordField
                control={passwordForm.control}
                name="currentPassword"
                label={t('current')}
                placeholder={t('currentPlaceholder')}
                autoComplete="current-password"
              />
              <PasswordField
                control={passwordForm.control}
                name="newPassword"
                label={t('new')}
                placeholder={t('newPlaceholder')}
                autoComplete="new-password"
                description={fieldHints.password}
              />
              <PasswordField
                control={passwordForm.control}
                name="confirmPassword"
                label={t('confirm')}
                placeholder={t('confirmPlaceholder')}
                autoComplete="new-password"
                description={fieldHints.password}
              />
              <p className="text-muted-foreground text-sm">
                {t('otherSessions')}
              </p>

              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end sm:space-x-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={close}
                  className="w-full sm:w-auto"
                >
                  {t('cancel')}
                </Button>
                <Button
                  type="submit"
                  loading={isLoading}
                  className="w-full sm:w-auto"
                >
                  {t(isLoading ? 'saving' : 'save')}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </CardContent>
    </Card>
  )
}
