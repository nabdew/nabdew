'use client';

import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { revokeOthersCopy } from '@/lib/admin-sessions/admin-sessions.policy';
import { SessionDialog } from './SessionDialog';

export function RevokeAllSessionsDialog({
  open,
  pending,
  error,
  onCancel,
  onConfirm
}: {
  open: boolean;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  const copy = revokeOthersCopy();

  return (
    <SessionDialog
      open={open}
      titleId="revoke-other-sessions-title"
      descriptionId="revoke-other-sessions-description"
      title={copy.title}
      description={copy.description}
      pending={pending}
      onCancel={onCancel}
    >
      {error ? (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending} autoFocus>
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={onConfirm}
          disabled={pending}
          aria-busy={pending}
          aria-label="Confirm sign out other sessions"
        >
          {pending ? 'Signing out…' : 'Confirm'}
        </Button>
      </div>
    </SessionDialog>
  );
}
