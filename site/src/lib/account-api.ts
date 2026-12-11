// Cliente de contas do navegador. Fala só com o proxy same-origin
// (`/api/backend/public/v1/*`): os cookies de sessão são httpOnly e o
// JavaScript nunca vê token algum. O Origin é o do próprio navegador.
//
// (O cliente gerado em `src/api` aponta para BACKEND_URL, que só existe no
// servidor: por isso as chamadas do navegador passam por aqui. Os tipos vêm
// do modelo gerado.)
import type {
  CreateOrderDto,
  CustomerConfirmDto,
  CustomerLoginDto,
  CustomerResetPasswordDto,
  CustomerSignUpDto,
  FavoriteSlugsDto,
  MergeFavoritesDto,
  MeProfileDto,
  MeUpdateDto,
  PublicOrderDto,
  PublicRegionStockDto
} from '@/api/model'

export const API_BASE = '/api/backend/public/v1'

// Dica NÃO sensível (só "houve login neste navegador"): evita tentar renovar a
// sessão de quem nunca entrou. Não guarda token, senha nem dado pessoal.
const HINT_KEY = 'preciosas_sessao'

export type ApiResult<T = unknown> = {
  ok: boolean
  status: number
  data: T | null
  // O nome do erro do backend (ex.: PROFILE_INCOMPLETE), quando houver.
  error: string | null
  // Falha de rede/timeout (sem resposta do servidor).
  network: boolean
}

function readHint(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

export function setSessionHint(value: boolean) {
  try {
    if (value) window.localStorage.setItem(HINT_KEY, '1')
    else window.localStorage.removeItem(HINT_KEY)
  } catch {
    // Armazenamento bloqueado: segue sem a dica.
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers:
        body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    let data: unknown = null
    const type = response.headers.get('content-type') ?? ''
    if (type.includes('json') && response.status !== 204) {
      data = await response.json().catch(() => null)
    }
    const error =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : null
    return {
      ok: response.ok,
      status: response.status,
      data: data as T | null,
      error,
      network: false
    }
  } catch {
    return { ok: false, status: 0, data: null, error: null, network: true }
  }
}

// Renova a sessão uma vez; devolve se conseguiu.
export async function refreshSession(): Promise<boolean> {
  const result = await request('POST', '/auth/refresh', {})
  if (!result.ok) setSessionHint(false)
  return result.ok
}

// Rotas autenticadas: em 401 tenta renovar a sessão e repete uma única vez.
async function authed<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<ApiResult<T>> {
  const first = await request<T>(method, path, body)
  if (first.status !== 401 || !readHint()) return first
  if (!(await refreshSession())) return first
  return request<T>(method, path, body)
}

// --- sessão ---

export async function checkSession(): Promise<boolean> {
  // Sem a dica não houve login neste navegador: não consulta (evita o 401 anônimo no console).
  if (!readHint()) return false
  const result = await request('GET', '/auth/session')
  if (result.ok) return true
  if (result.status === 401 && readHint()) return refreshSession()
  return false
}

// --- autenticação (respostas genéricas de propósito) ---

export const signUp = (dto: CustomerSignUpDto) =>
  request('POST', '/auth/sign-up', dto)

export const confirmAccount = (dto: CustomerConfirmDto) =>
  request('POST', '/auth/confirm', dto)

export const resendCode = (email: string) =>
  request('POST', '/auth/resend-code', { email })

export async function login(dto: CustomerLoginDto) {
  const result = await request('POST', '/auth/login', dto)
  if (result.ok) setSessionHint(true)
  return result
}

export async function logout() {
  const result = await request('POST', '/auth/logout', {})
  setSessionHint(false)
  return result
}

export const forgotPassword = (email: string) =>
  request('POST', '/auth/forgot-password', { email })

export const resetPassword = (dto: CustomerResetPasswordDto) =>
  request('POST', '/auth/reset-password', dto)

// --- perfil ---

export const getMe = () => authed<MeProfileDto>('GET', '/me')

export const updateMe = (dto: MeUpdateDto) =>
  authed<MeProfileDto>('PATCH', '/me', dto)

export async function deleteMe() {
  const result = await authed('DELETE', '/me')
  if (result.ok) setSessionHint(false)
  return result
}

// Exportação LGPD: devolve o texto JSON pronto para virar arquivo.
export async function exportMe(): Promise<ApiResult<unknown>> {
  return authed('GET', '/me/export')
}

// Peças do modelo nas revendedoras da região da cliente (só contagem).
export const getRegionStock = (slug: string) =>
  authed<PublicRegionStockDto>(
    'GET',
    `/catalog/${encodeURIComponent(slug)}/region-stock`
  )

// --- pedidos ---

export const createOrder = (dto: CreateOrderDto) =>
  authed<PublicOrderDto>('POST', '/orders', dto)

export const markWaOpened = (code: string) =>
  authed('PATCH', `/orders/${encodeURIComponent(code)}/wa-opened`, {})

// --- favoritos (cliente logada) ---

export const listMyFavorites = () =>
  authed<FavoriteSlugsDto>('GET', '/me/favorites')

export const addMyFavorite = (slug: string) =>
  authed('PUT', `/me/favorites/${encodeURIComponent(slug)}`)

export const removeMyFavorite = (slug: string) =>
  authed('DELETE', `/me/favorites/${encodeURIComponent(slug)}`)

export const mergeMyFavorites = (dto: MergeFavoritesDto) =>
  authed<FavoriteSlugsDto>('POST', '/me/favorites/merge', dto)

// Aviso anônimo (contador para a administração): só o visitorId, sem login.
// Quem chama ignora a falha.
export const setAnonymousFavorite = (
  slug: string,
  visitorId: string,
  on: boolean
) =>
  request(
    on ? 'PUT' : 'DELETE',
    `/catalog/${encodeURIComponent(slug)}/anonymous-favorite`,
    { visitorId }
  )
