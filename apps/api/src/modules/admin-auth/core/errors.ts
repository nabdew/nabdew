/**
 * Every admin authentication failure maps to one of these codes. Messages are
 * deliberately generic: none reveals whether an email exists, which factor
 * failed first, or why an account is not eligible.
 */
export type AdminAuthErrorCode =
  | 'invalid_credentials'
  | 'invalid_mfa_code'
  | 'invalid_challenge'
  | 'rate_limited'
  | 'unauthenticated'
  | 'session_expired'
  | 'forbidden'
  | 'invalid_origin';

const STATUS: Record<AdminAuthErrorCode, number> = {
  invalid_credentials: 401,
  invalid_mfa_code: 401,
  invalid_challenge: 401,
  rate_limited: 429,
  unauthenticated: 401,
  session_expired: 401,
  forbidden: 403,
  invalid_origin: 403
};

const MESSAGE: Record<AdminAuthErrorCode, string> = {
  invalid_credentials: 'Invalid email or password.',
  invalid_mfa_code: 'The verification code is not valid.',
  invalid_challenge: 'This sign-in attempt is no longer valid. Please sign in again.',
  rate_limited: 'Too many attempts. Please wait before trying again.',
  unauthenticated: 'Authentication required.',
  session_expired: 'Your session has expired. Please sign in again.',
  forbidden: 'You do not have access to this resource.',
  invalid_origin: 'Request origin is not allowed.'
};

export class AdminAuthError extends Error {
  readonly status: number;

  constructor(
    readonly code: AdminAuthErrorCode,
    readonly retryAfterSeconds?: number
  ) {
    super(MESSAGE[code]);
    this.name = 'AdminAuthError';
    this.status = STATUS[code];
  }
}
