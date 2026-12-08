'use server';

import { redirect } from 'next/navigation';
import {
  ADMIN_AUTH_MESSAGES,
  ADMIN_HOME_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_MFA_PATH,
  readMfaCode,
  safeAdminPath
} from '@/lib/admin-auth/admin-auth.validation';
import {
  cancelMfa,
  loginWithPassword,
  logoutAdminSession,
  resendMfaCode,
  verifyWithCode
} from '@/lib/admin-auth/admin-auth.service';
import type { AdminClientResult } from '@/lib/admin-auth/admin-auth.types';
import type { AdminFormState } from '@/lib/admin-auth/admin-auth.validation';

async function attempt(work: () => Promise<AdminClientResult>): Promise<AdminClientResult> {
  try {
    return await work();
  } catch {
    return { ok: false, code: 'unavailable', message: ADMIN_AUTH_MESSAGES.unavailable };
  }
}

export async function loginAdmin(
  _previous: AdminFormState,
  form: FormData
): Promise<AdminFormState> {
  const result = await attempt(() =>
    loginWithPassword(String(form.get('email') ?? ''), String(form.get('password') ?? ''))
  );
  if (!result.ok) return { error: result.message, fieldErrors: result.fieldErrors };
  if (result.status === 'authenticated') redirect(safeAdminPath(ADMIN_HOME_PATH));
  if (result.status === 'mfa_required') redirect(ADMIN_MFA_PATH);
  return { error: ADMIN_AUTH_MESSAGES.unavailable };
}

export async function submitAdminMfa(
  _previous: AdminFormState,
  form: FormData
): Promise<AdminFormState> {
  const intent = String(form.get('intent') ?? 'verify');

  if (intent === 'cancel') {
    try {
      await cancelMfa();
    } catch {
      return { error: ADMIN_AUTH_MESSAGES.unavailable };
    }
    redirect(ADMIN_LOGIN_PATH);
  }

  if (intent === 'resend') {
    const result = await attempt(() => resendMfaCode());
    if (!result.ok) return { error: result.message };
    redirect(`${ADMIN_MFA_PATH}?sent=1`);
  }

  if (intent !== 'verify') return { error: ADMIN_AUTH_MESSAGES.unavailable };

  const result = await attempt(() => verifyWithCode(readMfaCode(form)));
  if (!result.ok) return { error: result.message, fieldErrors: result.fieldErrors };
  if (result.status !== 'authenticated') return { error: ADMIN_AUTH_MESSAGES.unavailable };
  redirect(safeAdminPath(ADMIN_HOME_PATH));
}

export async function logoutAdmin(): Promise<void> {
  await logoutAdminSession();
  redirect(ADMIN_LOGIN_PATH);
}
