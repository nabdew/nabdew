'use client';

import { LoaderCircle } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { authSubmitLabel } from '@/lib/admin-auth/admin-auth.validation';

export function AuthLoadingButton({
  idle,
  pending,
  intent,
  variant = 'default',
  className,
  onIntent,
  busy = false,
  active
}: {
  idle: string;
  pending: string;
  intent?: string;
  variant?: 'default' | 'outline' | 'ghost';
  className?: string;
  onIntent?: () => void;
  busy?: boolean;
  active?: boolean;
}) {
  const status = useFormStatus();
  const submitted = status.data ? String(status.data.get('intent') ?? '') : '';
  const locked = busy || status.pending;
  const spinning = active ?? (status.pending && (intent ? submitted === intent : true));

  return (
    <Button
      type="submit"
      name={intent ? 'intent' : undefined}
      value={intent}
      variant={variant}
      className={cn('h-11 w-full', className)}
      disabled={locked}
      aria-busy={spinning}
      onPointerDown={onIntent}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onIntent?.();
      }}
    >
      {spinning && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />}
      {authSubmitLabel(spinning, idle, pending)}
    </Button>
  );
}
