import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import type { Response } from 'express';
import type { AdminAuthEngine, AdminPrincipal } from './core/engine';
import type { AdminAuthSettings } from './admin-auth.config';
import { AdminChallengeDto, AdminLoginDto, AdminMfaCodeDto } from './admin-auth.dto';
import { AdminOriginGuard, AdminSessionGuard, CurrentAdmin } from './admin-auth.guards';
import { ADMIN_AUTH_ENGINE, ADMIN_AUTH_SETTINGS } from './admin-auth.tokens';
import {
  adminView,
  clearSessionCookie,
  readSessionCookie,
  requestContext,
  setSessionCookie,
  type AdminRequest
} from './admin-http';

/**
 * Administrator authentication. Mounted at /api/v1/admin/auth, separate from
 * the merchant flow that Better Auth serves at /api/auth on the web app.
 *
 * There is intentionally no sign-up/register route here or anywhere else:
 * administrators are provisioned with `pnpm admin create` (see scripts/admin.ts).
 *
 * The controller only translates HTTP <-> engine; every security decision lives
 * in AdminAuthEngine.
 */
@Controller('admin/auth')
@UseGuards(AdminOriginGuard)
export class AdminAuthController {
  constructor(
    @Inject(ADMIN_AUTH_ENGINE) private readonly engine: AdminAuthEngine,
    @Inject(ADMIN_AUTH_SETTINGS) private readonly settings: AdminAuthSettings
  ) {}

  /** Step 1: email + password. Never creates a session. */
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Req() req: AdminRequest, @Body() body: AdminLoginDto) {
    const result = await this.engine.login(body, requestContext(req));
    return {
      mfaRequired: true,
      step: result.step,
      challengeToken: result.challengeToken,
      expiresAt: result.expiresAt.toISOString()
    };
  }

  /** Step 2 (enrolled admins): TOTP code → authenticated session cookie. */
  @Post('mfa/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verify(
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() body: AdminMfaCodeDto
  ) {
    const issued = await this.engine.verifyMfa(
      body,
      requestContext(req),
      readSessionCookie(req, this.settings)
    );
    setSessionCookie(res, this.settings, issued.sessionToken);
    return { authenticated: true, admin: adminView(issued.principal) };
  }

  /** Step 2a (pending admins): issue the TOTP secret, once per challenge. */
  @Post('mfa/enrollment')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async beginEnrollment(@Req() req: AdminRequest, @Body() body: AdminChallengeDto) {
    const details = await this.engine.beginEnrollment(body, requestContext(req));
    return { ...details, expiresAt: details.expiresAt.toISOString() };
  }

  /** Step 2b (pending admins): first valid code activates MFA → session cookie. */
  @Post('mfa/enrollment/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async completeEnrollment(
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() body: AdminMfaCodeDto
  ) {
    const issued = await this.engine.completeEnrollment(
      body,
      requestContext(req),
      readSessionCookie(req, this.settings)
    );
    setSessionCookie(res, this.settings, issued.sessionToken);
    return { authenticated: true, admin: adminView(issued.principal) };
  }

  @Get('me')
  @UseGuards(AdminSessionGuard)
  @Header('Cache-Control', 'no-store')
  me(@CurrentAdmin() admin: AdminPrincipal) {
    return adminView(admin);
  }

  /** Idempotent: always clears the cookie, revokes the session when one exists. */
  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Req() req: AdminRequest, @Res({ passthrough: true }) res: Response) {
    await this.engine.logout(readSessionCookie(req, this.settings), requestContext(req));
    clearSessionCookie(res, this.settings);
  }
}
