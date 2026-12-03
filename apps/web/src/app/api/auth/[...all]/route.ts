import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '@nabdew/shared/betterAuth';

export const runtime = 'nodejs';

/**
 * The only place users sign in, sign up, verify email or reset a password.
 * Nest verifies the resulting session cookie but never issues one.
 */
export async function GET(request: Request): Promise<Response> {
  return toNextJsHandler(await getAuth()).GET(request);
}

export async function POST(request: Request): Promise<Response> {
  return toNextJsHandler(await getAuth()).POST(request);
}
