/**
 * Pure rules for privileged admin authentication.
 *
 * The service applies these decisions. Nothing here talks to the database,
 * reads a secret, or treats a merchant session as an admin session.
 *
 * MFA is mandatory. The configured delivery method is email: this product has
 * mail delivery and no TOTP enrollment store. Remember-device is not part of
 * the security policy, so the login screen must not offer it.
 */

export const ADMIN_LOGIN_PATH = '/admin/login';
export const ADMIN_MFA_PATH = '/admin/verify-mfa';
export const ADMIN_HOME_PATH = '/admin';

export const ADMIN_SESSION_COOKIE = 'nabdew.admin.session';
export const ADMIN_MFA_COOKIE = 'nabdew.admin.mfa';

export const ADMIN_MFA_METHOD = 'email' as const;
export type AdminMfaMethod = typeof ADMIN_MFA_METHOD;

export const ADMIN_MFA_DIGITS = 6;
export const ADMIN_MFA_TTL_MS = 5 * 60 * 1000;
export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const ADMIN_MAX_MFA_ATTEMPTS = 5;
export const ADMIN_MAX_MFA_RESENDS = 3;
export const ADMIN_MFA_RESEND_COOLDOWN_MS = 30 * 1000;
export const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const ADMIN_LOGIN_MAX_FAILURES = 5;
export const ADMIN_LOGIN_MAX_IP_FAILURES = 30;

/** Device trust is not implemented. The login form must follow this flag. */
export const ADMIN_REMEMBER_DEVICE_SUPPORTED = false;

export const ADMIN_AUTH_CODES = [
  'invalid_input',
  'invalid_credentials',
  'unauthorized',
  'mfa_invalid',
  'mfa_expired',
  'mfa_locked',
  'mfa_missing',
  'resend_cooldown',
  'rate_limited',
  'unavailable'
] as const;

export type AdminAuthCode = (typeof ADMIN_AUTH_CODES)[number];

export const ADMIN_AUTH_MESSAGES: Record<AdminAuthCode, string> = {
  invalid_input: 'Check the highlighted fields and try again.',
  invalid_credentials: 'The email or password is incorrect.',
  unauthorized: 'You do not have access to the administration workspace.',
  mfa_invalid: 'That verification code is incorrect.',
  mfa_expired: 'That verification code has expired. Request a new one.',
  mfa_locked: 'Too many incorrect attempts. Sign in again to get a new code.',
  mfa_missing: 'Your verification session has ended. Sign in again.',
  resend_cooldown: 'Wait a moment before requesting another code.',
  rate_limited: 'Too many attempts. Wait a few minutes and try again.',
  unavailable: 'We could not complete sign-in. Check your connection and try again.'
};

const LOGIN_NOTICES = {
  expired: 'Your administration session expired. Sign in again.',
  denied: ADMIN_AUTH_MESSAGES.unauthorized,
  mfa: ADMIN_AUTH_MESSAGES.mfa_missing
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AdminFieldErrors {
  email?: string;
  password?: string;
  code?: string;
}

export interface AdminAccountFacts {
  role: 'user' | 'admin';
  isActive: boolean;
  isVerified: boolean;
}

export type AdminLoginDecision =
  | { status: 'invalid_credentials' }
  | { status: 'unauthorized' }
  | { status: 'mfa_required' };

export type AdminMfaDecision = 'ok' | 'invalid' | 'expired' | 'locked' | 'missing';

export type AdminResendDecision = 'ok' | 'missing' | 'unsupported' | 'cooldown' | 'limited';

export type AdminSessionDecision = 'ok' | 'missing' | 'expired' | 'unauthorized';

export function messageForAdminAuth(code: AdminAuthCode): string {
  return ADMIN_AUTH_MESSAGES[code];
}

/** Only known reasons become copy. Anything else is ignored. */
export function adminLoginNotice(reason: string | undefined | null): string | undefined {
  if (!reason || !(reason in LOGIN_NOTICES)) return undefined;
  return LOGIN_NOTICES[reason as keyof typeof LOGIN_NOTICES];
}

export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateAdminCredentials(input: {
  email: string;
  password: string;
}): AdminFieldErrors | null {
  const errors: AdminFieldErrors = {};
  const email = input.email.trim();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!input.password || input.password.length > 128) {
    errors.password = 'Enter your password.';
  }
  return errors.email || errors.password ? errors : null;
}

export function validateMfaCode(code: string): AdminFieldErrors | null {
  if (!/^\d{6}$/.test(code)) {
    return { code: 'Enter the 6-digit verification code.' };
  }
  return null;
}

export function applyMfaPaste(pasted: string): string[] {
  const digits = pasted.replace(/\D/g, '').slice(0, ADMIN_MFA_DIGITS).split('');
  return Array.from({ length: ADMIN_MFA_DIGITS }, (_, index) => digits[index] ?? '');
}

export function passwordFieldType(visible: boolean): 'password' | 'text' {
  return visible ? 'text' : 'password';
}

export function authSubmitLabel(pending: boolean, idle: string, pendingLabel: string): string {
  return pending ? pendingLabel : idle;
}

/**
 * Wrong password and unknown email share one outcome. A correct password for a
 * merchant, inactive, or unverified account is rejected without a session.
 */
export function classifyAdminLogin(input: {
  passwordMatches: boolean;
  account: AdminAccountFacts | null;
}): AdminLoginDecision {
  if (!input.account || !input.passwordMatches) return { status: 'invalid_credentials' };
  if (input.account.role !== 'admin' || !input.account.isActive || !input.account.isVerified) {
    return { status: 'unauthorized' };
  }
  return { status: 'mfa_required' };
}

export function classifyMfaAttempt(input: {
  found: boolean;
  consumed: boolean;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  codeMatches: boolean;
  now: number;
}): AdminMfaDecision {
  if (!input.found || input.consumed) return 'missing';
  if (input.attempts >= input.maxAttempts) return 'locked';
  if (input.now >= input.expiresAt) return 'expired';
  if (!input.codeMatches) {
    return input.attempts + 1 >= input.maxAttempts ? 'locked' : 'invalid';
  }
  return 'ok';
}

export function classifyMfaResend(input: {
  found: boolean;
  consumed: boolean;
  method: string;
  resendCount: number;
  maxResends: number;
  sentAt: number;
  now: number;
  cooldownMs: number;
}): AdminResendDecision {
  if (!input.found || input.consumed) return 'missing';
  if (input.method !== ADMIN_MFA_METHOD) return 'unsupported';
  if (input.resendCount >= input.maxResends) return 'limited';
  if (input.now - input.sentAt < input.cooldownMs) return 'cooldown';
  return 'ok';
}

export function classifyAdminSession(input: {
  session: { expiresAt: number; role: 'user' | 'admin'; isActive: boolean; isVerified: boolean } | null;
  now: number;
}): AdminSessionDecision {
  if (!input.session) return 'missing';
  if (input.now >= input.session.expiresAt) return 'expired';
  if (input.session.role !== 'admin' || !input.session.isActive || !input.session.isVerified) {
    return 'unauthorized';
  }
  return 'ok';
}

/** Fixed destinations only. User-supplied return paths are not honored. */
export function adminSessionRedirect(status: AdminSessionDecision): string | null {
  if (status === 'ok') return null;
  if (status === 'expired') return `${ADMIN_LOGIN_PATH}?reason=expired`;
  if (status === 'unauthorized') return `${ADMIN_LOGIN_PATH}?reason=denied`;
  return ADMIN_LOGIN_PATH;
}

/**
 * Rejects absolute URLs, protocol-relative paths, and anything outside the
 * admin workspace. Login never redirects with this unless the value is safe.
 */
export function safeAdminPath(candidate: string | undefined | null): string {
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//')) return ADMIN_HOME_PATH;
  if (candidate.includes('://') || candidate.includes('\\') || /[\u0000\r\n]/.test(candidate)) {
    return ADMIN_HOME_PATH;
  }
  if (!candidate.startsWith('/admin')) return ADMIN_HOME_PATH;
  if (
    candidate === ADMIN_LOGIN_PATH ||
    candidate.startsWith(`${ADMIN_LOGIN_PATH}?`) ||
    candidate === ADMIN_MFA_PATH ||
    candidate.startsWith(`${ADMIN_MFA_PATH}?`)
  ) {
    return ADMIN_HOME_PATH;
  }
  return candidate;
}

export function adminAuthHttpStatus(result: {
  ok: boolean;
  code?: AdminAuthCode;
  status?: string;
}): number {
  if (result.ok) return result.status === 'signed_out' ? 204 : 200;
  switch (result.code) {
    case 'invalid_input':
      return 400;
    case 'unauthorized':
      return 403;
    case 'rate_limited':
    case 'resend_cooldown':
      return 429;
    case 'unavailable':
      return 503;
    default:
      return 401;
  }
}

export function adminTransportIsSecure(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).protocol === 'https:';
  } catch {
    return true;
  }
}

export interface AdminCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
}

export function adminCookieOptions(secure: boolean, maxAgeSeconds: number): AdminCookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds
  };
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'your email';
  return `${local.slice(0, 1)}•••@${domain}`;
}

export function clientIp(forwarded: string | null | undefined, real: string | null | undefined): string | undefined {
  const raw = forwarded?.split(',')[0]?.trim() || real?.trim() || '';
  if (!raw || raw.length > 64 || /[\r\n]/.test(raw)) return undefined;
  return raw;
}

export function adminAuthOffersRegistration(): false {
  return false;
}
