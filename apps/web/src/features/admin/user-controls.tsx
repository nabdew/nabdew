'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/shared/action-form';
import { setUserActive, updateUserRole } from './actions';
import type { Role } from '@/lib/types';

const selectClass =
  'h-8 rounded-md border border-input bg-card px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50';

export function RoleControl({
  id,
  role,
  isSelf
}: {
  id: string;
  role: Role;
  isSelf: boolean;
}) {
  const [state, action] = useActionState(updateUserRole, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select
        name="role"
        key={role}
        defaultValue={role}
        disabled={isSelf}
        aria-label={`Role for ${id}`}
        className={selectClass}
      >
        <option value="user">Member</option>
        <option value="admin">Administrator</option>
      </select>
      {!isSelf && (
        <SubmitButton variant="outline" size="sm">
          Save
        </SubmitButton>
      )}
      {state.error && (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function ActiveControl({ id, isActive }: { id: string; isActive: boolean }) {
  const [state, action] = useActionState(setUserActive, {});
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="isActive" value={isActive ? 'false' : 'true'} />
      <SubmitButton variant={isActive ? 'ghost' : 'outline'} size="sm">
        {isActive ? 'Deactivate' : 'Reactivate'}
      </SubmitButton>
      {state.error && (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}
