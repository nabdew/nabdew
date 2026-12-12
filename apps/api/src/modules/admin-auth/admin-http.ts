import type { CookieOptions, Request, Response } from 'express';
import type { AdminPrincipal } from './core/engine';
import type { RequestContext } from './core/types';
import type { AdminAuthSettings } from './admin-auth.config';

/**
 * HTTP helpers for the admin surface, kept free of Nest so they can be unit
 * tested directly.
 */
export interface AdminRequest extends Request {
  admin?: AdminPrincipal;
}

export function requestContext(req: Request): RequestContext {
  const userAgent = req.get('user-agent');
  return {
    // `req.ip` honours the app's `trust proxy` setting, so X-Forwarded-For is
    // only believed when it was added by a trusted hop (the Next.js server).
    ip: req.ip ?? req.socket?.remoteAddress ?? null,
    userAgent: userAgent ? userAgent.slice(0, 512) : null
  };
}

export function cookieOptions(settings: AdminAuthSettings): CookieOptions {
  return {
    httpOnly: true,
    secure: settings.cookie.secure,
    // Strict: the admin cookie is never attached to cross-site requests, which
    // removes the CSRF vector for top-level navigations as well as subresources.
    sameSite: 'strict',
    path: '/'
  };
}

export function readSessionCookie(req: Request, settings: AdminAuthSettings): string | null {
  const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const value = cookies?.[settings.cookie.name];
  return typeof value === 'string' ? value : null;
}

export function setSessionCookie(res: Response, settings: AdminAuthSettings, token: string): void {
  res.cookie(settings.cookie.name, token, {
    ...cookieOptions(settings),
    maxAge: settings.cookie.maxAgeMs
  });
}

export function clearSessionCookie(res: Response, settings: AdminAuthSettings): void {
  res.clearCookie(settings.cookie.name, cookieOptions(settings));
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for state-changing admin requests: the browser-supplied Origin
 * (or Referer, when a privacy setting strips Origin) must be on the explicit
 * allow-list. Requests carrying neither are refused.
 */
export function hasTrustedOrigin(req: Request, allowed: readonly string[]): boolean {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return true;
  const origin = req.get('origin');
  const referer = req.get('referer');
  let candidate: string | null = null;
  try {
    if (origin && origin !== 'null') candidate = new URL(origin).origin;
    else if (referer) candidate = new URL(referer).origin;
  } catch {
    return false;
  }
  return candidate !== null && allowed.includes(candidate);
}

/** The only administrator fields the API returns. */
export function adminView(principal: AdminPrincipal) {
  return {
    id: principal.adminId,
    email: principal.email,
    name: principal.name,
    role: principal.role,
    permissions: principal.permissions,
    mfaEnabled: principal.mfaEnabled,
    session: {
      id: principal.session.id,
      createdAt: principal.session.createdAt.toISOString(),
      expiresAt: principal.session.expiresAt.toISOString(),
      idleExpiresAt: principal.session.idleExpiresAt.toISOString(),
      mfaVerifiedAt: principal.session.mfaVerifiedAt.toISOString()
    }
  };
}

export type AdminView = ReturnType<typeof adminView>;
