import { Module } from '@nestjs/common';
import { createAdminAuthEngine, loadAdminAuthSettings } from './admin-auth.config';
import { AdminAuthController } from './admin-auth.controller';
import { AdminOriginGuard, AdminPermissionsGuard, AdminSessionGuard } from './admin-auth.guards';
import { ADMIN_AUTH_ENGINE, ADMIN_AUTH_SETTINGS } from './admin-auth.tokens';

/**
 * Administrator authentication (BE-A-AUTH-01). Exports the guards so any
 * admin-only controller can be protected with:
 *
 *   @UseGuards(AdminSessionGuard, AdminPermissionsGuard)
 *   @RequireAdminPermissions('users:read')
 */
@Module({
  controllers: [AdminAuthController],
  providers: [
    { provide: ADMIN_AUTH_SETTINGS, useFactory: () => loadAdminAuthSettings() },
    { provide: ADMIN_AUTH_ENGINE, useFactory: () => createAdminAuthEngine() },
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard
  ],
  exports: [
    ADMIN_AUTH_ENGINE,
    ADMIN_AUTH_SETTINGS,
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard
  ]
})
export class AdminAuthModule {}
