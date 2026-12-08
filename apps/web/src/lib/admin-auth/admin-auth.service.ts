import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import {
  beginAdminLogin,
  discardAdminMfa,
  endAdminSession,
  readAdminMfaView,
  resendAdminMfa,
  resolveAdminSession,
  verifyAdminMfa,
  type AdminAuthResult,
  type AdminSessionResult,
  type AdminSetCookie
} from '@nabdew/shared/adminAuth';
import {
  ADMIN_MFA_COOKIE,
  ADMIN_SESSION_COOKIE,
  adminAuthHttpStatus,
  adminCookieOptions,
  adminTransportIsSecure,
  clientIp
} from '@nabdew/shared/adminAuthPolicy';
import type { AdminClientResult, AdminMfaChallengeView } from './admin-auth.types';

/**
 * Server-side admin auth boundary.
 *
 * Login, verification, resend, and sign-out call the shared admin auth module.
 * That module checks the credential hash directly and never opens a merchant
 * Better Auth session. Session and challenge tokens stay in HttpOnly cookies
 * and are never returned to client components. Reads from a Server Component
 * do not write cookies; retiring a stale session happens in a route handler.
 */

function cookieSecure(): boolean {
  return adminTransportIsSecure(
    process.env.BETTER_AUTH_URL || process.env.APP_URL || 'http://localhost:3000'
  );
}

function clearedCookie() {
  return adminCookieOptions(cookieSecure(), 0);
}

export function writeAdminCookies(
  jar: { set: (name: string, value: string, options: AdminSetCookie['options']) => void },
  result: AdminAuthResult
): void {
  for (const cookie of result.cookies) jar.set(cookie.name, cookie.value, cookie.options);
  const blank = clearedCookie();
  for (const name of result.clear) jar.set(name, '', blank);
}

async function applyAdminResult(result: AdminAuthResult): Promise<void> {
  writeAdminCookies(await cookies(), result);
}

function toClient(result: AdminAuthResult): AdminClientResult {
  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      message: result.message,
      fieldErrors: result.fieldErrors
    };
  }
  if (result.status === 'mfa_required' || result.status === 'resent') {
    return { ok: true, status: result.status, mfa: result.mfa };
  }
  return { ok: true, status: result.status };
}

async function requestMeta(): Promise<{ ip?: string; userAgent?: string }> {
  const incoming = await headers();
  return {
    ip: clientIp(incoming.get('x-forwarded-for'), incoming.get('x-real-ip')),
    userAgent: (incoming.get('user-agent') || '').slice(0, 255) || undefined
  };
}

async function cookieValue(name: string): Promise<string | undefined> {
  return (await cookies()).get(name)?.value;
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<AdminClientResult> {
  const result = await beginAdminLogin({ email, password, ...(await requestMeta()) });
  await applyAdminResult(result);
  return toClient(result);
}

export async function verifyWithCode(code: string): Promise<AdminClientResult> {
  const result = await verifyAdminMfa({
    challengeId: await cookieValue(ADMIN_MFA_COOKIE),
    code,
    ...(await requestMeta())
  });
  await applyAdminResult(result);
  return toClient(result);
}

export async function resendMfaCode(): Promise<AdminClientResult> {
  const result = await resendAdminMfa(await cookieValue(ADMIN_MFA_COOKIE));
  await applyAdminResult(result);
  return toClient(result);
}

export async function cancelMfa(): Promise<void> {
  const result = await discardAdminMfa(await cookieValue(ADMIN_MFA_COOKIE));
  await applyAdminResult(result);
}

export async function logoutAdminSession(): Promise<void> {
  const result = await endAdminSession(await cookieValue(ADMIN_SESSION_COOKIE));
  await applyAdminResult(result);
}

export const currentAdminSession = cache(async (): Promise<AdminSessionResult> => {
  return resolveAdminSession(await cookieValue(ADMIN_SESSION_COOKIE));
});

/** Route-handler only. Server Components cannot expire a cookie during render. */
export async function retireStaleAdminSession(): Promise<AdminSessionResult> {
  const result = await resolveAdminSession(await cookieValue(ADMIN_SESSION_COOKIE));
  if (result.status === 'expired' || result.status === 'unauthorized') {
    (await cookies()).set(ADMIN_SESSION_COOKIE, '', clearedCookie());
  }
  return result;
}

export async function currentMfaChallenge(): Promise<AdminMfaChallengeView | null> {
  return readAdminMfaView(await cookieValue(ADMIN_MFA_COOKIE));
}

export function adminClientStatus(result: AdminClientResult): number {
  if (result.ok) return result.status === 'signed_out' ? 204 : 200;
  return adminAuthHttpStatus({ ok: false, code: result.code });
}

export function adminClientBody(result: AdminClientResult): Record<string, unknown> {
  if (!result.ok) {
    return {
      code: result.code,
      message: result.message,
      ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {})
    };
  }
  if (result.status === 'mfa_required' || result.status === 'resent') {
    return {
      status: result.status,
      method: result.mfa.method,
      expiresAt: result.mfa.expiresAt,
      canResend: result.mfa.canResend
    };
  }
  return { status: result.status };
}
