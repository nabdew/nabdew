import {
  ADMIN_AUTH_MESSAGES,
  ADMIN_HOME_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_MFA_DIGITS,
  ADMIN_MFA_METHOD,
  ADMIN_MFA_PATH,
  ADMIN_REMEMBER_DEVICE_SUPPORTED,
  adminLoginNotice,
  applyMfaPaste,
  authSubmitLabel,
  maskEmail,
  passwordFieldType,
  safeAdminPath,
  validateAdminCredentials,
  validateMfaCode,
  type AdminFieldErrors,
  type AdminSessionDecision
} from '@nabdew/shared/adminAuthPolicy';

export {
  ADMIN_AUTH_MESSAGES,
  ADMIN_HOME_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_MFA_DIGITS,
  ADMIN_MFA_PATH,
  ADMIN_REMEMBER_DEVICE_SUPPORTED,
  adminLoginNotice,
  applyMfaPaste,
  authSubmitLabel,
  maskEmail,
  passwordFieldType,
  safeAdminPath,
  validateAdminCredentials,
  validateMfaCode,
  type AdminFieldErrors
};

/** Clears a stale admin cookie, then sends the person to sign in. Not a return URL. */
export const ADMIN_SESSION_END_PATH = '/admin/auth/session';

export const ADMIN_MFA_UNSUPPORTED_MESSAGE =
  'This verification method cannot be completed in the administration workspace. Sign in again.';

export interface AdminFormState {
  error?: string;
  fieldErrors?: AdminFieldErrors;
}

/**
 * Protected admin pages. An expired or rejected session is retired through a
 * route handler because Server Components cannot write cookies. Missing
 * sessions go straight to sign-in. The destination is never taken from the query.
 */
export function adminPortalEntry(status: AdminSessionDecision): string | null {
  if (status === 'ok') return null;
  if (status === 'expired' || status === 'unauthorized') return ADMIN_SESSION_END_PATH;
  return ADMIN_LOGIN_PATH;
}

/** Signed-in administrators skip verification. A missing challenge returns to sign-in. */
export function mfaScreenEntry(input: { signedIn: boolean; hasChallenge: boolean }): string | null {
  if (input.signedIn) return ADMIN_HOME_PATH;
  if (!input.hasChallenge) return `${ADMIN_LOGIN_PATH}?reason=mfa`;
  return null;
}

/** Email delivery can be resent. An authenticator code cannot. */
export function showMfaResend(method: string, canResend: boolean): boolean {
  return method === ADMIN_MFA_METHOD && canResend;
}

/** The configured email code and TOTP both use a fixed digit entry. */
export function mfaUsesDigitCode(method: string): boolean {
  return method === 'email' || method === 'totp';
}

export function mfaExpiryProvided(expiresAt: string | null | undefined): expiresAt is string {
  if (!expiresAt) return false;
  return !Number.isNaN(Date.parse(expiresAt));
}

export function expiredMfaLabel(canResend: boolean): string {
  return canResend
    ? 'This verification code has expired. Request a new one.'
    : 'This verification code has expired. Sign in again to request a new one.';
}

export function formatMfaExpiry(
  expiresAt: string,
  now = Date.now(),
  canResend = true
): { expired: boolean; label: string } | null {
  if (!mfaExpiryProvided(expiresAt)) return null;
  const remaining = Date.parse(expiresAt) - now;
  if (remaining <= 0) return { expired: true, label: expiredMfaLabel(canResend) };
  const totalSeconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: false,
    label: `Code expires in ${minutes}:${seconds.toString().padStart(2, '0')}`
  };
}

export function readMfaCode(form: FormData): string {
  const direct = String(form.get('code') ?? '').replace(/\D/g, '');
  if (direct.length >= ADMIN_MFA_DIGITS) return direct.slice(0, ADMIN_MFA_DIGITS);
  const digits = form
    .getAll('digit')
    .map((value) => String(value).replace(/\D/g, ''))
    .join('');
  return (digits || direct).slice(0, ADMIN_MFA_DIGITS);
}

export function digitsAfterChange(
  digits: string[],
  index: number,
  raw: string
): { digits: string[]; focus: number } {
  const cleaned = raw.replace(/\D/g, '');
  if (cleaned.length >= digits.length) {
    const next = applyMfaPaste(cleaned);
    const firstEmpty = next.findIndex((digit) => digit === '');
    return { digits: next, focus: firstEmpty === -1 ? next.length - 1 : firstEmpty };
  }
  const next = digits.slice();
  next[index] = cleaned.slice(-1);
  return {
    digits: next,
    focus: next[index] ? Math.min(index + 1, digits.length - 1) : index
  };
}

export function mfaBackspace(digits: string[], index: number): { digits: string[]; focus: number } {
  const next = digits.slice();
  if (next[index]) {
    next[index] = '';
    return { digits: next, focus: index };
  }
  const focus = Math.max(0, index - 1);
  next[focus] = '';
  return { digits: next, focus };
}

export function mfaArrowFocus(index: number, key: string, length: number): number | null {
  if (key === 'ArrowLeft') return Math.max(0, index - 1);
  if (key === 'ArrowRight') return Math.min(length - 1, index + 1);
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  return null;
}
