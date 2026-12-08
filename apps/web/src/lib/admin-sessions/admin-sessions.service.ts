import 'server-only';
import { cookies, headers } from 'next/headers';
import { parse } from 'set-cookie-parser';
import { getAuth, resolveIdentity } from '@nabdew/shared/betterAuth';
import {
  SESSION_MESSAGES,
  classifySessionResponse,
  messageForSessionFailure,
  partitionSessions,
  reauthAttemptFailure,
  revokedCount,
  type RawAuthSession
} from './admin-sessions.policy';
import type {
  SessionFailureCode,
  SessionMutationResult,
  SessionsResult
} from './admin-sessions.types';

type AuthFailure = { ok: false; code: SessionFailureCode; message: string };

async function requestHeaders(): Promise<Headers> {
  return new Headers(await headers());
}

async function applySetCookies(response: Response): Promise<void> {
  const jar = await cookies();
  for (const cookie of parse(response.headers.getSetCookie())) {
    const sameSite =
      typeof cookie.sameSite === 'string' ? cookie.sameSite.toLowerCase() : undefined;
    jar.set(cookie.name, cookie.value, {
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      path: cookie.path || '/',
      maxAge: cookie.maxAge,
      expires: cookie.expires,
      sameSite: sameSite === 'strict' || sameSite === 'none' ? sameSite : 'lax'
    });
  }
}

async function readBody(response: Response): Promise<unknown> {
  return response.json().catch(() => ({}));
}

function failure(code: SessionFailureCode, message = messageForSessionFailure(code)): AuthFailure {
  return { ok: false, code, message };
}

function asSession(value: unknown): RawAuthSession | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.token !== 'string') return null;
  return {
    id: row.id,
    token: row.token,
    createdAt: String(row.createdAt ?? ''),
    updatedAt: String(row.updatedAt ?? ''),
    expiresAt: String(row.expiresAt ?? ''),
    ipAddress: typeof row.ipAddress === 'string' ? row.ipAddress : null,
    userAgent: typeof row.userAgent === 'string' ? row.userAgent : null
  };
}

async function callSessions(
  run: (auth: Awaited<ReturnType<typeof getAuth>>, request: Headers) => Promise<Response>
): Promise<{ response: Response } | AuthFailure> {
  try {
    const auth = await getAuth();
    const response = await run(auth, await requestHeaders());
    return { response };
  } catch {
    return failure('unavailable');
  }
}

export async function loadAdminSessions(): Promise<SessionsResult> {
  const incoming = await requestHeaders();
  let identity: Awaited<ReturnType<typeof resolveIdentity>>;
  try {
    identity = await resolveIdentity(incoming);
  } catch {
    return failure('unavailable');
  }
  if (!identity?.session?.token) return failure('unauthenticated');
  if (identity.identity.role !== 'admin') return failure('forbidden');

  const called = await callSessions((auth, request) =>
    auth.api.listSessions({ headers: request, asResponse: true })
  );
  if (!('response' in called)) return called;

  const body = await readBody(called.response);
  const code = classifySessionResponse(called.response.status, body);
  if (code) return failure(code);
  if (!Array.isArray(body)) return failure('unavailable');

  const rows = body.flatMap((item) => {
    const row = asSession(item);
    return row ? [row] : [];
  });
  const list = partitionSessions(rows, identity.session.token);
  if (!list.current && list.others.length === 0) return failure('unauthenticated');
  return { ok: true, ...list };
}

async function reloadAfter(removedIds: string[], message: string): Promise<SessionMutationResult> {
  const listed = await loadAdminSessions();
  if (listed.ok) return { message, ...listed };
  return {
    ok: true,
    message,
    sessions: null,
    removedIds,
    refresh: { code: listed.code, message: listed.message }
  };
}

export async function revokeAdminSession(sessionId: string): Promise<SessionMutationResult> {
  const incoming = await requestHeaders();
  let identity: Awaited<ReturnType<typeof resolveIdentity>>;
  try {
    identity = await resolveIdentity(incoming);
  } catch {
    return failure('unavailable');
  }
  if (!identity?.session?.token) return failure('unauthenticated');
  if (identity.identity.role !== 'admin') return failure('forbidden');
  if (!sessionId || sessionId === identity.session.id)
    return failure('rejected', SESSION_MESSAGES.currentBlocked);

  const called = await callSessions((auth, request) =>
    auth.api.listSessions({ headers: request, asResponse: true })
  );
  if (!('response' in called)) return called;
  const listedBody = await readBody(called.response);
  const listedCode = classifySessionResponse(called.response.status, listedBody);
  if (listedCode) return failure(listedCode);
  if (!Array.isArray(listedBody)) return failure('unavailable');

  const match = listedBody.map(asSession).find((row) => row?.id === sessionId);
  if (!match) return failure('rejected', SESSION_MESSAGES.notFound);
  if (match.token === identity.session.token)
    return failure('rejected', SESSION_MESSAGES.currentBlocked);

  const revoked = await callSessions((auth, request) =>
    auth.api.revokeSession({
      headers: request,
      body: { token: match.token },
      asResponse: true
    })
  );
  if (!('response' in revoked)) return revoked;
  const revokedBody = await readBody(revoked.response);
  const revokedCode = classifySessionResponse(revoked.response.status, revokedBody);
  if (revokedCode) return failure(revokedCode);
  const status =
    revokedBody && typeof revokedBody === 'object' && 'status' in revokedBody
      ? (revokedBody as { status?: unknown }).status
      : undefined;
  if (status !== true) {
    const refreshed = await loadAdminSessions();
    if (!refreshed.ok) return refreshed;
    return { ...failure('rejected'), sessions: refreshed };
  }
  return reloadAfter([sessionId], SESSION_MESSAGES.revokeSuccess);
}

export async function revokeOtherAdminSessions(): Promise<SessionMutationResult> {
  const incoming = await requestHeaders();
  let identity: Awaited<ReturnType<typeof resolveIdentity>>;
  try {
    identity = await resolveIdentity(incoming);
  } catch {
    return failure('unavailable');
  }
  if (!identity?.session?.token) return failure('unauthenticated');
  if (identity.identity.role !== 'admin') return failure('forbidden');

  const before = await loadAdminSessions();
  if (!before.ok) return before;
  const otherIds = before.others.map((session) => session.id);

  const revoked = await callSessions((auth, request) =>
    auth.api.revokeOtherSessions({ headers: request, asResponse: true })
  );
  if (!('response' in revoked)) return revoked;
  const body = await readBody(revoked.response);
  const code = classifySessionResponse(revoked.response.status, body);
  if (code) return failure(code);
  const status =
    body && typeof body === 'object' && 'status' in body
      ? (body as { status?: unknown }).status
      : undefined;
  if (status !== true) {
    const refreshed = await loadAdminSessions();
    if (!refreshed.ok) return refreshed;
    return { ...failure('rejected'), sessions: refreshed };
  }
  const count = revokedCount(body);
  const message =
    count === null
      ? SESSION_MESSAGES.revokeOthersSuccess
      : `${count} other ${count === 1 ? 'session was' : 'sessions were'} signed out.`;
  return reloadAfter(otherIds, message);
}

export async function reauthenticateAdmin(password: string): Promise<{ ok: true } | AuthFailure> {
  const incoming = await requestHeaders();
  let identity: Awaited<ReturnType<typeof resolveIdentity>>;
  try {
    identity = await resolveIdentity(incoming);
  } catch {
    return failure('unavailable');
  }
  if (!identity) return failure('unauthenticated');
  if (identity.identity.role !== 'admin') return failure('forbidden');
  if (!password) return failure('rejected', SESSION_MESSAGES.passwordRequired);

  let response: Response;
  try {
    response = await (
      await getAuth()
    ).api.signInEmail({
      body: { email: identity.identity.email, password },
      headers: incoming,
      asResponse: true
    });
  } catch {
    return failure('unavailable');
  }
  if (!response.ok) {
    const body = await readBody(response);
    const code = reauthAttemptFailure(response.status, body);
    if (code === 'reauth_required') return failure(code);
    return failure('rejected', SESSION_MESSAGES.passwordRejected);
  }
  await applySetCookies(response);
  return { ok: true };
}
