'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { choice, text } from '@/lib/validation';
import type { ActionState } from '@/lib/action-state';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function userId(form: FormData): string {
  const id = text(form, 'id', 64);
  if (!ID.test(id)) throw new Error('Invalid user identifier.');
  return id;
}

export async function updateUserRole(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    await api(`/api/v1/users/${userId(form)}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: choice(form, 'role', ['user', 'admin']) })
    });
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }
  revalidatePath('/admin/users');
  revalidatePath('/dashboard');
  return { success: 'Role updated.' };
}

export async function setUserActive(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  const active = choice(form, 'isActive', ['true', 'false']) === 'true';
  try {
    await api(`/api/v1/users/${userId(form)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: active })
    });
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }
  revalidatePath('/admin/users');
  revalidatePath('/dashboard');
  return { success: active ? 'Account reactivated.' : 'Account deactivated.' };
}
