import { SESSION_MESSAGES } from '@/lib/admin-sessions/admin-sessions.policy';

export function SessionsEmptyState() {
  return (
    <p className="rounded-xl border border-dashed border-border bg-card px-5 py-8 text-sm text-muted-foreground">
      {SESSION_MESSAGES.empty}
    </p>
  );
}
