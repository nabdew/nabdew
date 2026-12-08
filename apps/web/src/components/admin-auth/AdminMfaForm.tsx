'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { submitAdminMfa } from '@/features/admin-auth/actions';
import type { AdminMfaChallengeView } from '@/lib/admin-auth/admin-auth.types';
import {
  ADMIN_MFA_DIGITS,
  ADMIN_MFA_UNSUPPORTED_MESSAGE,
  applyMfaPaste,
  digitsAfterChange,
  expiredMfaLabel,
  formatMfaExpiry,
  mfaArrowFocus,
  mfaBackspace,
  mfaExpiryProvided,
  mfaUsesDigitCode,
  readMfaCode,
  showMfaResend,
  validateMfaCode,
  type AdminFormState
} from '@/lib/admin-auth/admin-auth.validation';
import { adminAuthCard } from './AdminAuthLayout';
import { AuthErrorMessage } from './AuthErrorMessage';
import { AuthLoadingButton } from './AuthLoadingButton';

function MfaExpiry({
  expiresAt,
  canResend,
  initiallyExpired
}: {
  expiresAt: string;
  canResend: boolean;
  initiallyExpired: boolean;
}) {
  const [label, setLabel] = useState<string | null>(
    initiallyExpired ? expiredMfaLabel(canResend) : null
  );
  const [expired, setExpired] = useState(initiallyExpired);

  useEffect(() => {
    const tick = () => {
      const view = formatMfaExpiry(expiresAt, Date.now(), canResend);
      setLabel(view?.label ?? null);
      setExpired(Boolean(view?.expired));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [canResend, expiresAt]);

  if (!label) return null;
  return (
    <p
      className={expired ? 'text-sm font-medium text-destructive' : 'text-sm text-muted-foreground'}
      role={expired ? 'status' : undefined}
    >
      {label}
    </p>
  );
}

function MfaCodeFields({
  invalid,
  errorId,
  pending
}: {
  invalid: boolean;
  errorId?: string;
  pending: boolean;
}) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length: ADMIN_MFA_DIGITS }, () => '')
  );

  function focusAt(index: number) {
    const input = inputs.current[index];
    input?.focus();
    input?.select();
  }

  return (
    <>
      <input type="hidden" name="code" value={digits.join('')} />
      <div
        role="group"
        aria-label="Verification code"
        aria-describedby={errorId}
        className="grid grid-cols-6 gap-1.5 sm:gap-2"
      >
        {digits.map((digit, index) => (
          <Input
            key={index}
            ref={(node) => {
              inputs.current[index] = node;
            }}
            name="digit"
            value={digit}
            disabled={pending}
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            pattern="[0-9]*"
            maxLength={ADMIN_MFA_DIGITS}
            aria-label={`Digit ${index + 1} of ${ADMIN_MFA_DIGITS}`}
            aria-invalid={invalid || undefined}
            autoFocus={index === 0}
            className="h-12 px-0 text-center text-lg font-semibold tabular-nums"
            onChange={(event) => {
              const next = digitsAfterChange(digits, index, event.target.value);
              setDigits(next.digits);
              focusAt(next.focus);
            }}
            onPaste={(event) => {
              event.preventDefault();
              const next = applyMfaPaste(event.clipboardData.getData('text'));
              setDigits(next);
              const firstEmpty = next.findIndex((value) => value === '');
              focusAt(firstEmpty === -1 ? ADMIN_MFA_DIGITS - 1 : firstEmpty);
            }}
            onKeyDown={(event) => {
              const target = mfaArrowFocus(index, event.key, ADMIN_MFA_DIGITS);
              if (target !== null) {
                event.preventDefault();
                focusAt(target);
                return;
              }
              if (event.key === 'Backspace') {
                event.preventDefault();
                const next = mfaBackspace(digits, index);
                setDigits(next.digits);
                focusAt(next.focus);
              }
            }}
          />
        ))}
      </div>
    </>
  );
}

export function AdminMfaForm({
  challenge,
  resent = false
}: {
  challenge: AdminMfaChallengeView;
  resent?: boolean;
}) {
  const [state, submit, pending] = useActionState(submitAdminMfa, {} as AdminFormState);
  const [clientError, setClientError] = useState<string | undefined>();
  const [activeIntent, setActiveIntent] = useState<string | null>(null);
  const intentRef = useRef('verify');
  const digitEntry = mfaUsesDigitCode(challenge.method);
  const codeError = clientError || state.fieldErrors?.code;
  const errorId = codeError ? 'admin-mfa-error' : undefined;

  return (
    <div className={adminAuthCard}>
      <h2 className="text-3xl font-semibold tracking-tight">Verification</h2>
      <p className="mt-3 text-muted-foreground">
        {digitEntry
          ? `Enter the 6-digit code sent to ${challenge.destination}.`
          : 'Additional verification is required before the administration workspace opens.'}
      </p>
      <form
        action={submit}
        className="mt-8 flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          const native = event.nativeEvent;
          const submitter =
            native instanceof SubmitEvent && native.submitter instanceof HTMLButtonElement
              ? native.submitter
              : null;
          const intent = submitter?.value || intentRef.current || 'verify';
          intentRef.current = 'verify';
          if (intent !== 'verify') {
            setClientError(undefined);
            setActiveIntent(intent);
            return;
          }
          if (!digitEntry) {
            event.preventDefault();
            setClientError(ADMIN_MFA_UNSUPPORTED_MESSAGE);
            return;
          }
          const errors = validateMfaCode(readMfaCode(new FormData(event.currentTarget, submitter)));
          if (errors?.code) {
            event.preventDefault();
            setClientError(errors.code);
            return;
          }
          setClientError(undefined);
          setActiveIntent(intent);
        }}
      >
        {digitEntry ? (
          <MfaCodeFields invalid={Boolean(codeError)} errorId={errorId} pending={pending} />
        ) : (
          <AuthErrorMessage message={ADMIN_MFA_UNSUPPORTED_MESSAGE} />
        )}
        {digitEntry && mfaExpiryProvided(challenge.expiresAt) ? (
          <MfaExpiry
            expiresAt={challenge.expiresAt}
            canResend={challenge.canResend}
            initiallyExpired={challenge.expired}
          />
        ) : null}
        {codeError ? <FieldError id="admin-mfa-error">{codeError}</FieldError> : null}
        <AuthErrorMessage message={state.error} />
        {!state.error && resent ? (
          <Alert variant="success">
            <AlertDescription>A new verification code has been sent.</AlertDescription>
          </Alert>
        ) : null}
        {digitEntry ? (
          <AuthLoadingButton
            intent="verify"
            idle="Verify code"
            pending="Verifying…"
            busy={pending}
            active={pending && activeIntent === 'verify'}
            onIntent={() => {
              intentRef.current = 'verify';
            }}
          />
        ) : null}
        {showMfaResend(challenge.method, challenge.canResend) ? (
          <AuthLoadingButton
            intent="resend"
            variant="outline"
            idle="Send a new code"
            pending="Sending…"
            busy={pending}
            active={pending && activeIntent === 'resend'}
            onIntent={() => {
              intentRef.current = 'resend';
            }}
          />
        ) : null}
        <AuthLoadingButton
          intent="cancel"
          variant="ghost"
          idle="Back to sign in"
          pending="Returning…"
          busy={pending}
          active={pending && activeIntent === 'cancel'}
          onIntent={() => {
            intentRef.current = 'cancel';
          }}
        />
      </form>
    </div>
  );
}
