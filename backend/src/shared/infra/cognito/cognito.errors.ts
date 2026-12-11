// Conjunto pequeno de erros de domínio do Cognito. A camada HTTP (2.4) os torna
// genéricos para a cliente; aqui eles servem só para o código decidir o que fazer.
export type CognitoErrorCode =
  | 'InvalidCredentials'
  | 'CodeMismatch'
  | 'CodeExpired'
  | 'UserExists'
  | 'UserNotConfirmed'
  | 'TooManyRequests'
  | 'InvalidPassword'
  | 'Unknown'

export class CognitoError extends Error {
  constructor(
    readonly code: CognitoErrorCode,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'CognitoError'
  }
}

// Nome da exceção do SDK -> erro de domínio. Usuário inexistente e senha errada
// caem no mesmo código de propósito (não revelar se a conta existe).
const BY_AWS_NAME: Record<string, CognitoErrorCode> = {
  NotAuthorizedException: 'InvalidCredentials',
  UserNotFoundException: 'InvalidCredentials',
  UsernameExistsException: 'UserExists',
  UserNotConfirmedException: 'UserNotConfirmed',
  CodeMismatchException: 'CodeMismatch',
  ExpiredCodeException: 'CodeExpired',
  TooManyRequestsException: 'TooManyRequests',
  LimitExceededException: 'TooManyRequests',
  TooManyFailedAttemptsException: 'TooManyRequests',
  InvalidPasswordException: 'InvalidPassword'
}

/** Traduz um erro do SDK sem repassar a mensagem original (pode conter e-mail). */
export function translateAwsError(error: unknown): CognitoError {
  if (error instanceof CognitoError) return error
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: unknown }).name)
      : ''
  return new CognitoError(BY_AWS_NAME[name] ?? 'Unknown')
}
