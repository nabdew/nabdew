import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import type { Response } from 'express';
import type { AdminPrincipal } from './core/engine';
import type { AdminReauthService } from './core/reauth';
import type { AdminSessionManager } from './core/sessions';
import type { AdminAuthSettings } from './admin-auth.config';
import { AdminReauthStartDto, AdminReauthVerifyDto } from './admin-auth.dto';
import {
  AdminOriginGuard,
  AdminSessionGuard,
  CurrentAdmin,
  RequiresReauth
} from './admin-auth.guards';
import {
  ADMIN_AUTH_SETTINGS,
  ADMIN_REAUTH_SERVICE,
  ADMIN_SESSION_MANAGER
} from './admin-auth.tokens';
import { clearSessionCookie, requestContext, type AdminRequest } from './admin-http';

/**
 * The signed-in administrator's own sessions (BE-A-AUTH-02).
 *
 * Whose sessions, and which one is "current", always come from the session
 * cookie resolved by AdminSessionGuard — never from the request body or URL.
 */
@Controller('admin/auth/sessions')
@UseGuards(AdminSessionGuard, AdminOriginGuard)
export class AdminSessionsController {
  constructor(
    @Inject(ADMIN_SESSION_MANAGER) private readonly sessions: AdminSessionManager,
    @Inject(ADMIN_AUTH_SETTINGS) private readonly settings: AdminAuthSettings
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentAdmin() admin: AdminPrincipal) {
    return this.sessions.list(admin);
  }

  /**
   * Revoke one of my sessions. Another session needs a `sessions.revoke`
   * reauthentication bound to its id; revoking the current session is a
   * logout and needs none (the cookie is cleared in the response).
   */
  @Delete(':sessionId')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequiresReauth('sessions.revoke', {
    resourceParam: 'sessionId',
    when: (req) =>
      String(req.params?.sessionId ?? '').toLowerCase() !== req.admin?.session.id.toLowerCase()
  })
  async revoke(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('sessionId') sessionId: string,
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await this.sessions.revoke(admin, sessionId, requestContext(req));
    if (result.currentSessionRevoked) clearSessionCookie(res, this.settings);
    return { success: true, ...result };
  }

  /** Revoke all my other sessions; requires a `sessions.revoke_others` reauthentication. */
  @Post('revoke-others')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequiresReauth('sessions.revoke_others')
  async revokeOthers(@CurrentAdmin() admin: AdminPrincipal, @Req() req: AdminRequest) {
    const result = await this.sessions.revokeOthers(admin, requestContext(req));
    return { success: true, ...result };
  }
}

/** Step-up reauthentication for sensitive actions. */
@Controller('admin/auth/reauthenticate')
@UseGuards(AdminSessionGuard, AdminOriginGuard)
export class AdminReauthController {
  constructor(@Inject(ADMIN_REAUTH_SERVICE) private readonly reauth: AdminReauthService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async start(
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
    @Body() body: AdminReauthStartDto
  ) {
    const issued = await this.reauth.start(admin, body, requestContext(req));
    return { ...issued, expiresAt: issued.expiresAt.toISOString() };
  }

  @Post('verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verify(
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
    @Body() body: AdminReauthVerifyDto
  ) {
    const grant = await this.reauth.verify(admin, body, requestContext(req));
    return {
      reauthenticated: true,
      action: grant.action,
      resourceId: grant.resourceId,
      grantExpiresAt: grant.grantExpiresAt.toISOString()
    };
  }
}
