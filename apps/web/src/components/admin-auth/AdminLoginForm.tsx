'use client';

import { useActionState, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { loginAdmin } from '@/features/admin-auth/actions';
import {
  ADMIN_REMEMBER_DEVICE_SUPPORTED,
  validateAdminCredentials,
  type AdminFieldErrors,
  type AdminFormState
} from '@/lib/admin-auth/admin-auth.validation';
import { adminAuthCard } from './AdminAuthLayout';
import { AuthErrorMessage } from './AuthErrorMessage';
import { AuthLoadingButton } from './AuthLoadingButton';
import { PasswordInput } from './PasswordInput';

function LoginFields({
  fieldErrors,
  pending
}: {
  fieldErrors: AdminFieldErrors;
  pending: boolean;
}) {
  const emailError = fieldErrors.email;
  const passwordError = fieldErrors.password;

  return (
    <FieldGroup>
      <Field data-invalid={emailError ? true : undefined}>
        <FieldLabel htmlFor="admin-email">Email</FieldLabel>
        <Input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          autoFocus
          required
          maxLength={254}
          disabled={pending}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? 'admin-email-error' : undefined}
          placeholder="admin@company.com"
        />
        {emailError && <FieldError id="admin-email-error">{emailError}</FieldError>}
      </Field>
      <Field data-invalid={passwordError ? true : undefined}>
        <FieldLabel htmlFor="admin-password">Password</FieldLabel>
        <PasswordInput
          id="admin-password"
          invalid={Boolean(passwordError)}
          describedBy={passwordError ? 'admin-password-error' : undefined}
          disabled={pending}
        />
        {passwordError && <FieldError id="admin-password-error">{passwordError}</FieldError>}
      </Field>
      {ADMIN_REMEMBER_DEVICE_SUPPORTED ? (
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" name="remember" className="size-4 accent-brand-green" />
          Remember this device
        </label>
      ) : null}
    </FieldGroup>
  );
}

export function AdminLoginForm({ notice }: { notice?: string }) {
  const [state, submit, pending] = useActionState(loginAdmin, {} as AdminFormState);
  const [clientErrors, setClientErrors] = useState<AdminFieldErrors>({});
  const fieldErrors = {
    email: clientErrors.email || state.fieldErrors?.email,
    password: clientErrors.password || state.fieldErrors?.password
  };

  return (
    <div className={adminAuthCard}>
      <h2 className="text-3xl font-semibold tracking-tight">Admin Portal</h2>
      <p className="mt-3 text-muted-foreground">Sign in to access your administration workspace.</p>
      <form
        action={submit}
        className="mt-8 flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          const data = new FormData(event.currentTarget);
          const errors = validateAdminCredentials({
            email: String(data.get('email') ?? ''),
            password: String(data.get('password') ?? '')
          });
          if (errors) {
            event.preventDefault();
            setClientErrors(errors);
            return;
          }
          setClientErrors({});
        }}
      >
        <LoginFields fieldErrors={fieldErrors} pending={pending} />
        <AuthErrorMessage message={state.error} />
        {!state.error && notice ? (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}
        <AuthLoadingButton idle="Sign in" pending="Signing in…" busy={pending} active={pending} />
      </form>
    </div>
  );
}
