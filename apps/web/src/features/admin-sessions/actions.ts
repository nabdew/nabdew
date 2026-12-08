'use server';

import { redirect } from 'next/navigation';
import {
  loadAdminSessions,
  reauthenticateAdmin,
  revokeAdminSession,
  revokeOtherAdminSessions
} from '@/lib/admin-sessions/admin-sessions.service';
import { SESSION_EXPIRED_PATH } from '@/lib/admin-sessions/admin-sessions.policy';
import type {
  SessionMutationResult,
  SessionsResult
} from '@/lib/admin-sessions/admin-sessions.types';

function redirectIfEnded(result: { ok: boolean; code?: string }): void {
  if (!result.ok && result.code === 'unauthenticated') redirect(SESSION_EXPIRED_PATH);
}

export async function refreshAdminSessions(): Promise<SessionsResult> {
  const result = await loadAdminSessions();
  redirectIfEnded(result);
  return result;
}

export async function revokeOneAdminSession(sessionId: string): Promise<SessionMutationResult> {
  const result = await revokeAdminSession(sessionId);
  redirectIfEnded(result);
  return result;
}

export async function revokeOtherSessionsAction(): Promise<SessionMutationResult> {
  const result = await revokeOtherAdminSessions();
  redirectIfEnded(result);
  return result;
}

export async function confirmAdminPassword(
  _previous: { error?: string },
  form: FormData
): Promise<{ error?: string; ok?: true }> {
  const result = await reauthenticateAdmin(String(form.get('password') ?? ''));
  if (!result.ok && result.code === 'unauthenticated') redirect(SESSION_EXPIRED_PATH);
  if (!result.ok) return { error: result.message };
  return { ok: true };
}
