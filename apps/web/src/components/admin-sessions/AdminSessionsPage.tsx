'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeading } from '@/components/layout/workspace-shell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  refreshAdminSessions,
  revokeOneAdminSession,
  revokeOtherSessionsAction
} from '@/features/admin-sessions/actions';
import {
  actionAfterReauth,
  beginSubmission,
  listFromMutation,
  otherSessionsEmpty,
  sessionTitle
} from '@/lib/admin-sessions/admin-sessions.policy';
import type {
  AdminSessionList,
  PendingSessionAction,
  SessionMutationResult,
  SessionsResult
} from '@/lib/admin-sessions/admin-sessions.types';
import { CurrentSessionCard } from './CurrentSessionCard';
import { ReauthenticationDialog } from './ReauthenticationDialog';
import { RevokeAllSessionsDialog } from './RevokeAllSessionsDialog';
import { RevokeSessionDialog } from './RevokeSessionDialog';
import { SessionList } from './SessionList';
import { SessionsEmptyState } from './SessionsEmptyState';
import { SessionsErrorState } from './SessionsErrorState';
import { SessionsLoadingSkeleton } from './SessionsLoadingSkeleton';
import { SessionTimestamp } from './SessionTimestamp';

function asList(result: SessionsResult | SessionMutationResult): AdminSessionList | null {
  if (!result.ok) return 'sessions' in result ? (result.sessions ?? null) : null;
  if ('sessions' in result && result.sessions === null) return null;
  return { current: result.current, others: result.others, refreshedAt: result.refreshedAt };
}

export function AdminSessionsPage({ initial }: { initial: SessionsResult }) {
  const router = useRouter();
  const [result, setResult] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(
    initial.ok || initial.code === 'reauth_required' ? null : initial.message
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(!initial.ok && initial.code === 'reauth_required');
  const [reauthAttempt, setReauthAttempt] = useState(0);
  const pendingRef = useRef<PendingSessionAction | null>(
    !initial.ok && initial.code === 'reauth_required' ? { type: 'refresh' } : null
  );
  const inFlight = useRef(false);

  const list = result.ok ? result : null;
  const target = list?.others.find((session) => session.id === revokeId) ?? null;

  const openReauth = useCallback((action: PendingSessionAction) => {
    pendingRef.current = action;
    setReauthAttempt((value) => value + 1);
    setReauthOpen(true);
  }, []);

  const run = useCallback(
    async (action: PendingSessionAction) => {
      if (!beginSubmission(inFlight.current)) return;
      inFlight.current = true;
      setBusy(true);
      setNotice(null);
      setActionError(null);
      setPageError(null);
      try {
        const response =
          action.type === 'refresh'
            ? await refreshAdminSessions()
            : action.type === 'revoke'
              ? await revokeOneAdminSession(action.sessionId)
              : await revokeOtherSessionsAction();

        if (!response.ok && response.code === 'reauth_required') {
          openReauth(action);
          return;
        }

        if (!response.ok) {
          if (action.type === 'refresh') setPageError(response.message);
          else setActionError(response.message);
          const next = asList(response);
          if (next) setResult({ ok: true, ...next });
          return;
        }

        if ('refresh' in response && response.sessions === null) {
          setResult((current) =>
            current.ok ? { ok: true, ...listFromMutation(response, current) } : current
          );
          setPageError(response.refresh.message);
        } else {
          const next = asList(response);
          if (next) setResult({ ok: true, ...next });
        }

        if (action.type !== 'refresh' && 'message' in response) setNotice(response.message);
        setRevokeId(null);
        setRevokeAllOpen(false);
        router.refresh();
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [openReauth, router]
  );

  const onVerified = useCallback(() => {
    const action = pendingRef.current;
    pendingRef.current = null;
    setReauthOpen(false);
    if (action && actionAfterReauth('ok') === 'run') void run(action);
  }, [run]);

  function cancelReauth() {
    pendingRef.current = null;
    setReauthOpen(false);
  }

  const others = list?.others ?? [];
  const bulkDisabled = busy || !list || otherSessionsEmpty({ others });

  return (
    <div>
      <PageHeading
        eyebrow="Administration"
        title="Active sessions"
        description="Review the devices signed in to your administrator account, and sign out any you no longer trust."
        actions={
          <Button
            type="button"
            variant="outline"
            disabled={bulkDisabled}
            aria-busy={busy && revokeAllOpen}
            onClick={() => {
              setActionError(null);
              setRevokeAllOpen(true);
            }}
          >
            Sign out other sessions
          </Button>
        }
      />

      {list ? (
        <p className="mb-6 text-sm text-muted-foreground">
          Last refreshed <SessionTimestamp value={list.refreshedAt} />
        </p>
      ) : null}

      {notice ? (
        <Alert variant="success" className="mb-6">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      {pageError && list ? (
        <div className="mb-6">
          <SessionsErrorState message={pageError} onRetry={() => void run({ type: 'refresh' })} />
        </div>
      ) : null}

      {!list ? (
        busy ? (
          <SessionsLoadingSkeleton />
        ) : !result.ok && result.code === 'reauth_required' && reauthOpen ? (
          <p className="text-sm text-muted-foreground">{result.message}</p>
        ) : (
          <SessionsErrorState
            message={
              pageError ??
              (!result.ok
                ? result.message
                : 'We could not reach the session service. Check your connection and try again.')
            }
            onRetry={() => void run({ type: 'refresh' })}
          />
        )
      ) : (
        <div className="flex flex-col gap-8" aria-busy={busy}>
          <section aria-labelledby="current-session-heading">
            <h2
              id="current-session-heading"
              className="mb-3 text-sm font-semibold tracking-wide text-brand-green uppercase"
            >
              This device
            </h2>
            {list.current ? (
              <CurrentSessionCard session={list.current} />
            ) : (
              <p className="text-sm text-muted-foreground">
                This device was not included in the session list.
              </p>
            )}
          </section>

          <section aria-labelledby="other-sessions-heading">
            <h2
              id="other-sessions-heading"
              className="mb-3 text-sm font-semibold tracking-wide text-brand-green uppercase"
            >
              Other sessions
            </h2>
            {otherSessionsEmpty({ others }) ? (
              <SessionsEmptyState />
            ) : (
              <SessionList
                sessions={others}
                disabled={busy}
                onRevoke={(sessionId) => {
                  setActionError(null);
                  setRevokeId(sessionId);
                }}
              />
            )}
          </section>
        </div>
      )}

      <RevokeSessionDialog
        open={Boolean(target)}
        sessionTitle={target ? sessionTitle(target) : 'This session'}
        pending={(busy || reauthOpen) && Boolean(target)}
        error={actionError}
        onCancel={() => {
          if (busy || reauthOpen) return;
          setRevokeId(null);
          setActionError(null);
        }}
        onConfirm={() => {
          if (!target) return;
          void run({ type: 'revoke', sessionId: target.id });
        }}
      />

      <RevokeAllSessionsDialog
        open={revokeAllOpen}
        pending={(busy || reauthOpen) && revokeAllOpen}
        error={actionError}
        onCancel={() => {
          if (busy || reauthOpen) return;
          setRevokeAllOpen(false);
          setActionError(null);
        }}
        onConfirm={() => void run({ type: 'revoke-others' })}
      />

      <ReauthenticationDialog
        open={reauthOpen}
        attempt={reauthAttempt}
        onVerified={onVerified}
        onCancel={cancelReauth}
      />
    </div>
  );
}
