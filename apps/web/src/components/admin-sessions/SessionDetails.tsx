import type { AdminSessionView } from '@/lib/admin-sessions/admin-sessions.types';
import { SessionTimestamp } from './SessionTimestamp';

export function SessionDetails({ session }: { session: AdminSessionView }) {
  const rows: Array<[string, string | null]> = [
    ['Created', session.createdAt],
    ['Last active', session.updatedAt],
    ['Expires', session.expiresAt],
    ['IP address', session.ipAddress],
    ['Device type', session.device],
    ['Browser', session.browser],
    ['Operating system', session.os]
  ];

  return (
    <details className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">Session details</summary>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-all">
              {label === 'Created' || label === 'Last active' || label === 'Expires' ? (
                <SessionTimestamp value={value ?? ''} />
              ) : (
                (value ?? 'Not provided')
              )}
            </dd>
          </div>
        ))}
        {session.userAgent ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Reported browser string</dt>
            <dd className="font-medium break-all">{session.userAgent}</dd>
          </div>
        ) : null}
      </dl>
    </details>
  );
}
