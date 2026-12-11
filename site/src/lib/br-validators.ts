// Validação e máscaras de campos brasileiros e a política de senha.
// O backend revalida tudo: aqui é só para orientar a cliente antes do envio.

export const onlyDigits = (value: string) => value.replace(/\D/g, '')

// --- CPF ---

export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value)
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false
  const check = (length: number) => {
    let sum = 0
    for (let i = 0; i < length; i++) {
      sum += Number(digits[i]) * (length + 1 - i)
    }
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10])
}

export function formatCpf(value: string): string {
  const d = onlyDigits(value).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

// --- Telefone (DDD + 10 ou 11 dígitos) ---

export function isValidPhone(value: string): boolean {
  const d = onlyDigits(value)
  if (d.length !== 10 && d.length !== 11) return false
  // DDD nunca começa com 0.
  if (d.startsWith('0')) return false
  // Celular (11 dígitos) começa com 9.
  return d.length === 10 || d[2] === '9'
}

export function formatPhone(value: string): string {
  const d = onlyDigits(value).slice(0, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  const ddd = d.slice(0, 2)
  const rest = d.slice(2)
  if (rest.length <= 4) return `(${ddd}) ${rest}`
  const split = d.length === 11 ? 5 : 4
  if (rest.length <= split) return `(${ddd}) ${rest}`
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`
}

// --- CEP ---

export const isValidCep = (value: string) => onlyDigits(value).length === 8

export function formatCep(value: string): string {
  const d = onlyDigits(value).slice(0, 8)
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`
}

// --- Política de senha (a mesma do backend) ---

export type PasswordChecks = {
  length: boolean
  lower: boolean
  upper: boolean
  number: boolean
  ok: boolean
}

export function checkPassword(password: string): PasswordChecks {
  const length = password.length >= 10 && password.length <= 128
  const lower = /[a-z]/.test(password)
  const upper = /[A-Z]/.test(password)
  const number = /\d/.test(password)
  return {
    length,
    lower,
    upper,
    number,
    ok: length && lower && upper && number
  }
}
