export interface AdminSessionView {
  id: string;
  current: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  status: 'active';
}

export interface AdminSessionList {
  current: AdminSessionView | null;
  others: AdminSessionView[];
  refreshedAt: string;
}

export type SessionFailureCode =
  'reauth_required' | 'unauthenticated' | 'forbidden' | 'unavailable' | 'rejected';

export type SessionsResult =
  ({ ok: true } & AdminSessionList) | { ok: false; code: SessionFailureCode; message: string };

export type SessionMutationResult =
  | ({ ok: true; message: string } & AdminSessionList)
  | {
      ok: true;
      message: string;
      sessions: null;
      removedIds: string[];
      refresh: { code: SessionFailureCode; message: string };
    }
  | { ok: false; code: SessionFailureCode; message: string; sessions?: AdminSessionList };

export type PendingSessionAction =
  { type: 'refresh' } | { type: 'revoke'; sessionId: string } | { type: 'revoke-others' };

export type ReauthOutcome = 'ok' | 'failed' | 'cancelled';
