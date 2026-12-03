'use server';

import { revalidatePath } from 'next/cache';
import { api, ApiError } from '@/lib/api';
import { optionalText, text } from '@/lib/validation';
import type { ActionState } from '@/lib/action-state';
import type { User } from '@/lib/types';

export async function updateProfile(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    await api<User>('/api/v1/users/me', {
      method: 'PATCH',
      body: JSON.stringify({
        name: text(form, 'name', 80),
        jobTitle: optionalText(form, 'jobTitle', 80) ?? '',
        company: optionalText(form, 'company', 80) ?? '',
        bio: optionalText(form, 'bio', 500) ?? '',
        timezone: optionalText(form, 'timezone', 64) ?? 'UTC',
        locale: optionalText(form, 'locale', 16) ?? 'en'
      })
    });
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }

  revalidatePath('/profile');
  revalidatePath('/dashboard');
  return { success: 'Profile saved.' };
}
