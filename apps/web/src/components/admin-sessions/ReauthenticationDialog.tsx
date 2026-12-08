'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { confirmAdminPassword } from '@/features/admin-sessions/actions';
import { SESSION_MESSAGES } from '@/lib/admin-sessions/admin-sessions.policy';
import { SessionDialog } from './SessionDialog';

function ReauthenticationForm({
  onVerified,
  onCancel
}: {
  onVerified: () => void;
  onCancel: () => void;
}) {
  const [state, action] = useActionState(confirmAdminPassword, {});
  const [clientError, setClientError] = useState<string | null>(null);
  const cancelled = useRef(false);
  const verified = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok || cancelled.current || verified.current) return;
    verified.current = true;
    onVerified();
  }, [state.ok, onVerified]);

  useEffect(() => {
    if (state.error) formRef.current?.reset();
  }, [state.error]);

  function cancel() {
    cancelled.current = true;
    onCancel();
  }

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(event) => {
        const password = new FormData(event.currentTarget).get('password');
        if (typeof password !== 'string' || password.length === 0) {
          event.preventDefault();
          setClientError(SESSION_MESSAGES.passwordRequired);
          return;
        }
        setClientError(null);
      }}
    >
      <ReauthenticationBody error={clientError || state.error} onCancel={cancel} />
    </form>
  );
}

function ReauthenticationBody({ error, onCancel }: { error?: string; onCancel: () => void }) {
  const { pending } = useFormStatus();

  return (
    <SessionDialog
      open
      titleId="reauthenticate-title"
      descriptionId="reauthenticate-description"
      title="Confirm it is you"
      description={`${SESSION_MESSAGES.reauth} A successful check starts a new session for this browser.`}
      pending={pending}
      onCancel={onCancel}
    >
      <Field className="mt-5" data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor="admin-reauth-password">Password</FieldLabel>
        <Input
          id="admin-reauth-password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'admin-reauth-error' : undefined}
        />
        {error ? <FieldError id="admin-reauth-error">{error}</FieldError> : null}
      </Field>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending} aria-label="Confirm password">
          {pending ? 'Checking…' : 'Confirm'}
        </Button>
      </div>
    </SessionDialog>
  );
}

export function ReauthenticationDialog({
  open,
  attempt,
  onVerified,
  onCancel
}: {
  open: boolean;
  attempt: number;
  onVerified: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return <ReauthenticationForm key={attempt} onVerified={onVerified} onCancel={onCancel} />;
}
