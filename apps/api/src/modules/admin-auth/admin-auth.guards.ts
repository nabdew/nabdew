import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { AdminAuthEngine, AdminPrincipal } from './core/engine';
import { AdminAuthError } from './core/errors';
import { hasPermissions, type AdminPermission } from './core/permissions';
import type { AdminAuthSettings } from './admin-auth.config';
import { ADMIN_AUTH_ENGINE, ADMIN_AUTH_SETTINGS, ADMIN_PERMISSIONS_KEY } from './admin-auth.tokens';
import {
  clearSessionCookie,
  hasTrustedOrigin,
  readSessionCookie,
  requestContext,
  type AdminRequest
} from './admin-http';

/**
 * Resolves the admin session cookie — and only that cookie. The merchant
 * Better Auth cookie is never consulted, so no merchant session (whatever its
 * `role`) can satisfy this guard. MFA challenges live in a different table and
 * are never accepted as sessions.
 */
@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(
    @Inject(ADMIN_AUTH_ENGINE) private readonly engine: AdminAuthEngine,
    @Inject(ADMIN_AUTH_SETTINGS) private readonly settings: AdminAuthSettings
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<AdminRequest>();
    const token = readSessionCookie(req, this.settings);
    try {
      req.admin = await this.engine.authenticate(token, requestContext(req));
      return true;
    } catch (error) {
      if (token && error instanceof AdminAuthError) {
        clearSessionCookie(http.getResponse<Response>(), this.settings);
      }
      throw error;
    }
  }
}

/** CSRF: state-changing admin requests must come from an allow-listed origin. */
@Injectable()
export class AdminOriginGuard implements CanActivate {
  constructor(@Inject(ADMIN_AUTH_SETTINGS) private readonly settings: AdminAuthSettings) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    if (!hasTrustedOrigin(req, this.settings.trustedOrigins)) {
      throw new AdminAuthError('invalid_origin');
    }
    return true;
  }
}

/** Require permissions derived server-side from the admin's provisioned role. */
export const RequireAdminPermissions = (...permissions: AdminPermission[]) =>
  SetMetadata(ADMIN_PERMISSIONS_KEY, permissions);

@Injectable()
export class AdminPermissionsGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<AdminPermission[]>(ADMIN_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass()
      ]) ?? [];
    const admin = context.switchToHttp().getRequest<AdminRequest>().admin;
    // No principal means AdminSessionGuard did not run: deny, never allow.
    if (!admin) throw new AdminAuthError('unauthenticated');
    if (!hasPermissions(admin.role, required)) throw new AdminAuthError('forbidden');
    return true;
  }
}

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminPrincipal => {
    const admin = context.switchToHttp().getRequest<AdminRequest>().admin;
    if (!admin) throw new AdminAuthError('unauthenticated');
    return admin;
  }
);
