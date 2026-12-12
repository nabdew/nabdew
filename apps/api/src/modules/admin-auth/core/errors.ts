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
  | 'invalid_origin'
  | 'session_not_found'
  | 'reauth_required'
  | 'invalid_reauth_challenge'
  | 'reauth_challenge_expired'
  | 'reauth_failed'
  | 'auth_unavailable';

const STATUS: Record<AdminAuthErrorCode, number> = {
  invalid_credentials: 401,
  invalid_mfa_code: 401,
  invalid_challenge: 401,
  rate_limited: 429,
  unauthenticated: 401,
  session_expired: 401,
  forbidden: 403,
  invalid_origin: 403,
  session_not_found: 404,
  // Reauthentication outcomes are 403, never 401: a 401 from the admin API
  // always means "this session is gone", so clients can treat it uniformly.
  reauth_required: 403,
  invalid_reauth_challenge: 403,
  reauth_challenge_expired: 403,
  reauth_failed: 403,
  auth_unavailable: 503
};

const MESSAGE: Record<AdminAuthErrorCode, string> = {
  invalid_credentials: 'Invalid email or password.',
  invalid_mfa_code: 'The verification code is not valid.',
  invalid_challenge: 'This sign-in attempt is no longer valid. Please sign in again.',
  rate_limited: 'Too many attempts. Please wait before trying again.',
  unauthenticated: 'Authentication required.',
  session_expired: 'Your session has expired. Please sign in again.',
  forbidden: 'You do not have access to this resource.',
  invalid_origin: 'Request origin is not allowed.',
  session_not_found: 'That session is no longer active.',
  reauth_required: 'Confirm your identity to continue with this action.',
  invalid_reauth_challenge: 'This confirmation request is not valid. Start again.',
  reauth_challenge_expired: 'This confirmation request has expired. Start again.',
  reauth_failed: 'We could not confirm your identity.',
  auth_unavailable: 'Authentication is temporarily unavailable. Please try again.'
};

export class AdminAuthError extends Error {
  readonly status: number;

  constructor(
    readonly code: AdminAuthErrorCode,
    readonly retryAfterSeconds?: number,
    /** Safe, non-secret context the client needs (e.g. which action needs reauth). */
    readonly details?: Record<string, string | null>
  ) {
    super(MESSAGE[code]);
    this.name = 'AdminAuthError';
    this.status = STATUS[code];
  }
}
