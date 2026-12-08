import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { resolveAdminSession, readRequestCookie } from '../../shared/adminAuth';
import { ADMIN_SESSION_COOKIE } from '../../shared/adminAuthPolicy';
import type { AuthenticatedRequest } from './contracts';

/**
 * Privileged routes require the admin session cookie issued after MFA.
 * A merchant Better Auth session is not accepted, even when its role is admin.
 */
@Injectable()
export class AdminSessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.cookie;
    const raw = Array.isArray(header) ? header.join('; ') : header;
    const resolved = await resolveAdminSession(readRequestCookie(raw, ADMIN_SESSION_COOKIE));
    if (resolved.status !== 'ok') throw new UnauthorizedException('Authentication required');
    req.identity = resolved.identity;
    return true;
  }
}
