'use client';

import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { revokeConfirmCopy } from '@/lib/admin-sessions/admin-sessions.policy';
import { SessionDialog } from './SessionDialog';

export function RevokeSessionDialog({
  open,
  sessionTitle,
  pending,
  error,
  onCancel,
  onConfirm
}: {
  open: boolean;
  sessionTitle: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  const copy = revokeConfirmCopy(sessionTitle);

  return (
    <SessionDialog
      open={open}
      titleId="revoke-session-title"
      descriptionId="revoke-session-description"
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
          aria-label="Confirm revoke session"
        >
          {pending ? 'Revoking…' : 'Confirm'}
        </Button>
      </div>
    </SessionDialog>
  );
}
