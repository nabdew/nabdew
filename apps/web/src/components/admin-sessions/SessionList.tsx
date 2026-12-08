'use client';

import type { AdminSessionView } from '@/lib/admin-sessions/admin-sessions.types';
import { SessionListItem } from './SessionListItem';

export function SessionList({
  sessions,
  disabled,
  onRevoke
}: {
  sessions: AdminSessionView[];
  disabled: boolean;
  onRevoke: (sessionId: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {sessions.map((session) => (
        <SessionListItem
          key={session.id}
          session={session}
          disabled={disabled}
          onRevoke={onRevoke}
        />
      ))}
    </ul>
  );
}
