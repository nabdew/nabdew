'use client';

import Link from 'next/link';
import { useActionState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { FormAction } from '@/lib/action-state';

export function SubmitButton({
  children = 'Save',
  variant = 'default',
  size = 'default',
  className
}: {
  children?: ReactNode;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary' | 'ghost';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending} className={className}>
      {pending && <LoaderCircle className="animate-spin" />}
      {pending ? 'Saving…' : children}
    </Button>
  );
}

export function ActionForm({
  action,
  children,
  submit = 'Save',
  variant,
  className,
  successHref
}: {
  action: FormAction;
  children?: ReactNode;
  submit?: string;
  variant?: 'default' | 'outline' | 'destructive' | 'secondary' | 'ghost';
  className?: string;
  successHref?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className || 'flex flex-col gap-5'}>
      {children}
      {state.error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      {state.success && (
        <Alert variant="success" role="status">
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>
      )}
      {state.success && successHref && (
        <Link className="text-sm font-medium text-primary underline underline-offset-4" href={successHref}>
          Continue
        </Link>
      )}
      <div>
        <SubmitButton variant={variant}>{submit}</SubmitButton>
      </div>
    </form>
  );
}
