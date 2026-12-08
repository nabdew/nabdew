'use client';

import { Button } from '@/components/ui/button';
import { sessionTitle } from '@/lib/admin-sessions/admin-sessions.policy';
import type { AdminSessionView } from '@/lib/admin-sessions/admin-sessions.types';
import { SessionDetails } from './SessionDetails';
import { SessionStatusBadge } from './SessionStatusBadge';

export function SessionListItem({
  session,
  disabled,
  onRevoke
}: {
  session: AdminSessionView;
  disabled: boolean;
  onRevoke: (sessionId: string) => void;
}) {
  const title = sessionTitle(session);

  return (
    <li className="rounded-xl border border-border bg-card px-5 py-5 shadow-[0_1px_2px_rgba(18,61,50,0.04)]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <SessionStatusBadge current={false} />
          <h3 className="mt-3 text-base font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {session.ipAddress ? `IP address ${session.ipAddress}` : 'IP address not provided'}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={disabled}
          aria-label={`Revoke session for ${title}`}
          onClick={() => onRevoke(session.id)}
        >
          Revoke session
        </Button>
      </div>
      <SessionDetails session={session} />
    </li>
  );
}
