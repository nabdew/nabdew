import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { AdminAuthEngine, AdminPrincipal } from './core/engine';
import { AdminAuthError } from './core/errors';
import { hasPermissions, type AdminPermission } from './core/permissions';
import type { AdminReauthService } from './core/reauth';
import { SENSITIVE_ACTIONS, type SensitiveAction } from './core/sensitive-actions';
import type { AdminAuthSettings } from './admin-auth.config';
import {
  ADMIN_AUTH_ENGINE,
  ADMIN_AUTH_SETTINGS,
  ADMIN_PASSIVE_KEY,
  ADMIN_PERMISSIONS_KEY,
  ADMIN_REAUTH_KEY,
  ADMIN_REAUTH_SERVICE
} from './admin-auth.tokens';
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
    @Inject(ADMIN_AUTH_SETTINGS) private readonly settings: AdminAuthSettings,
    @Inject(Reflector) private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<AdminRequest>();
    const token = readSessionCookie(req, this.settings);
    const passive =
      this.reflector.getAllAndOverride<boolean>(ADMIN_PASSIVE_KEY, [
        context.getHandler(),
        context.getClass()
      ]) === true || isPassiveRequest(req);
    try {
      req.admin = await this.engine.authenticate(token, requestContext(req), { touch: !passive });
      return true;
    } catch (error) {
      // Clear the cookie only when the session itself is dead, not on a 503.
      if (token && error instanceof AdminAuthError && error.status === 401) {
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

/**
 * Qualifying activity: every authenticated admin request refreshes the idle
 * timer, except (a) routes marked `@PassiveAdminActivity()` and (b) requests
 * that send `X-Admin-Activity: passive` (background polling). A client can use
 * the header only to NOT extend its session, so trusting it is safe.
 */
export const PassiveAdminActivity = () => SetMetadata(ADMIN_PASSIVE_KEY, true);

function isPassiveRequest(req: AdminRequest): boolean {
  return String(req.get('x-admin-activity') ?? '').toLowerCase() === 'passive';
}

interface ReauthRequirement {
  action: SensitiveAction;
  /** Route parameter carrying the resource id, for resource-bound actions. */
  resourceParam?: string;
  /** When given, reauthentication applies only to requests matching it. */
  when?: (req: AdminRequest) => boolean;
}

/**
 * Mark an operation as sensitive. The handler runs only after one fresh,
 * single-use reauthentication grant for exactly this action (and resource) is
 * consumed; otherwise the request fails with 403 `reauth_required` and the
 * operation does not execute. Must sit below AdminSessionGuard (class-level
 * guards run first); without a resolved admin it fails closed.
 */
export const RequiresReauth = (
  action: SensitiveAction,
  options: Omit<ReauthRequirement, 'action'> = {}
) => {
  if (SENSITIVE_ACTIONS[action].resourceBound && !options.resourceParam) {
    throw new Error(`@RequiresReauth('${action}') needs a resourceParam`);
  }
  return applyDecorators(
    SetMetadata(ADMIN_REAUTH_KEY, { action, ...options } satisfies ReauthRequirement),
    UseGuards(AdminReauthGuard)
  );
};

@Injectable()
export class AdminReauthGuard implements CanActivate {
  constructor(
    @Inject(ADMIN_REAUTH_SERVICE) private readonly reauth: AdminReauthService,
    @Inject(Reflector) private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.get<ReauthRequirement | undefined>(
      ADMIN_REAUTH_KEY,
      context.getHandler()
    );
    if (!requirement) return true;
    const req = context.switchToHttp().getRequest<AdminRequest>();
    if (!req.admin) throw new AdminAuthError('unauthenticated');
    if (requirement.when && !requirement.when(req)) return true;

    const params = (req.params ?? {}) as Record<string, string | undefined>;
    const resourceId = requirement.resourceParam ? params[requirement.resourceParam] : null;
    await this.reauth.authorize(req.admin, requirement.action, resourceId, requestContext(req));
    return true;
  }
}
