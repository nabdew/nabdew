import { NextResponse } from 'next/server';
import { adminSessionRedirect } from '@nabdew/shared/adminAuthPolicy';
import { retireStaleAdminSession } from '@/lib/admin-auth/admin-auth.service';
import { ADMIN_HOME_PATH, ADMIN_LOGIN_PATH } from '@/lib/admin-auth/admin-auth.validation';

export const dynamic = 'force-dynamic';

/**
 * Retires an expired or rejected admin cookie, then returns to a fixed path.
 * The request URL is only the origin for the redirect. It is not a return path.
 */
export async function GET(request: Request) {
  const session = await retireStaleAdminSession();
  const destination =
    session.status === 'ok'
      ? ADMIN_HOME_PATH
      : (adminSessionRedirect(session.status) ?? ADMIN_LOGIN_PATH);
  return NextResponse.redirect(new URL(destination, request.url));
}
