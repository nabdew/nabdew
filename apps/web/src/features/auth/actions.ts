'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { parse } from 'set-cookie-parser';
import { getAuth } from '@nabdew/shared/betterAuth';
import { PASSWORD_HINT, isStrongPassword } from '@nabdew/shared/password';
import { text } from '@/lib/validation';
import type { ActionState } from '@/lib/action-state';

/**
 * Better Auth answers with Set-Cookie headers. Server actions run on the server,
 * so those cookies have to be copied into Next's cookie jar explicitly before
 * the browser ever sees the response.
 */
async function collectCookies(response: Response): Promise<ActionState> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = typeof body?.message === 'string' ? body.message : undefined;
    return {
      error:
        response.status === 403
          ? 'Verify your email before signing in. Check your inbox for the verification link.'
          : message || 'Unable to complete this request.'
    };
  }

  const jar = await cookies();
  for (const cookie of parse(response.headers.getSetCookie())) {
    const sameSite =
      typeof cookie.sameSite === 'string' ? cookie.sameSite.toLowerCase() : undefined;
    jar.set(cookie.name, cookie.value, {
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      path: cookie.path || '/',
      maxAge: cookie.maxAge,
      expires: cookie.expires,
      sameSite: sameSite === 'strict' || sameSite === 'none' ? sameSite : 'lax'
    });
  }
  return {};
}

export async function login(_previous: ActionState, form: FormData): Promise<ActionState> {
  let state: ActionState;
  try {
    state = await collectCookies(
      await (
        await getAuth()
      ).api.signInEmail({
        body: {
          email: text(form, 'email', 254).toLowerCase(),
          password: text(form, 'password', 128)
        },
        headers: await headers(),
        asResponse: true
      })
    );
  } catch {
    return { error: 'Unable to sign in. Check your details and try again.' };
  }
  if (state.error) return state;
  redirect('/dashboard');
}

export async function register(_previous: ActionState, form: FormData): Promise<ActionState> {
  try {
    const password = text(form, 'password', 128);
    if (!isStrongPassword(password)) return { error: PASSWORD_HINT };

    const state = await collectCookies(
      await (
        await getAuth()
      ).api.signUpEmail({
        body: {
          name: text(form, 'name', 80),
          email: text(form, 'email', 254).toLowerCase(),
          password,
          callbackURL: '/verify-email?verified=true'
        },
        headers: await headers(),
        asResponse: true
      })
    );
    return state.error
      ? state
      : { success: 'Check your inbox to verify your email, then sign in.' };
  } catch {
    return { error: 'Unable to create your account. Please try again.' };
  }
}

export async function forgotPassword(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    await (
      await getAuth()
    ).api.requestPasswordReset({
      body: {
        email: text(form, 'email', 254).toLowerCase(),
        redirectTo: '/reset-password'
      },
      headers: await headers()
    });
    return {
      success: 'If an account exists, a reset link is on its way. Check your inbox.'
    };
  } catch {
    return { error: 'Unable to request a reset. Please try again.' };
  }
}

export async function resetPassword(_previous: ActionState, form: FormData): Promise<ActionState> {
  try {
    const password = text(form, 'password', 128);
    if (password !== text(form, 'confirmation', 128)) {
      return { error: 'The two passwords do not match.' };
    }
    if (!isStrongPassword(password)) return { error: PASSWORD_HINT };

    await (
      await getAuth()
    ).api.resetPassword({
      body: { token: text(form, 'token', 500), newPassword: password },
      headers: await headers()
    });
    return { success: 'Password updated. You can sign in with the new password.' };
  } catch {
    return { error: 'This reset link is invalid or expired. Request another one.' };
  }
}

export async function resendVerification(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    await (
      await getAuth()
    ).api.sendVerificationEmail({
      body: {
        email: text(form, 'email', 254).toLowerCase(),
        callbackURL: '/verify-email?verified=true'
      },
      headers: await headers()
    });
    return { success: 'Check your inbox for the verification link.' };
  } catch {
    return { error: 'Unable to send verification. Please try again.' };
  }
}

export async function logout(): Promise<void> {
  await collectCookies(
    await (
      await getAuth()
    ).api.signOut({ headers: await headers(), asResponse: true })
  );
  redirect('/login');
}
