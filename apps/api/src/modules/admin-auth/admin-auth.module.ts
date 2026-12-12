import { Module } from '@nestjs/common';
import {
  createAdminAuthServices,
  loadAdminAuthSettings,
  type AdminAuthServices
} from './admin-auth.config';
import { AdminAuthCleanupJob } from './admin-auth.cleanup';
import { AdminAuthController } from './admin-auth.controller';
import {
  AdminOriginGuard,
  AdminPermissionsGuard,
  AdminReauthGuard,
  AdminSessionGuard
} from './admin-auth.guards';
import { AdminReauthController, AdminSessionsController } from './admin-sessions.controller';
import {
  ADMIN_AUTH_ENGINE,
  ADMIN_AUTH_SERVICES,
  ADMIN_AUTH_SETTINGS,
  ADMIN_REAUTH_SERVICE,
  ADMIN_SESSION_MANAGER
} from './admin-auth.tokens';

/**
 * Administrator authentication (BE-A-AUTH-01) and session management
 * (BE-A-AUTH-02). Exports the guards so any admin-only controller can use:
 *
 *   @UseGuards(AdminSessionGuard, AdminPermissionsGuard)
 *   @RequireAdminPermissions('users:read')
 *   @RequiresReauth('users.set_status', { resourceParam: 'id' })   // sensitive ops
 */
@Module({
  controllers: [AdminAuthController, AdminSessionsController, AdminReauthController],
  providers: [
    { provide: ADMIN_AUTH_SETTINGS, useFactory: () => loadAdminAuthSettings() },
    { provide: ADMIN_AUTH_SERVICES, useFactory: () => createAdminAuthServices() },
    {
      provide: ADMIN_AUTH_ENGINE,
      useFactory: (services: AdminAuthServices) => services.engine,
      inject: [ADMIN_AUTH_SERVICES]
    },
    {
      provide: ADMIN_SESSION_MANAGER,
      useFactory: (services: AdminAuthServices) => services.sessions,
      inject: [ADMIN_AUTH_SERVICES]
    },
    {
      provide: ADMIN_REAUTH_SERVICE,
      useFactory: (services: AdminAuthServices) => services.reauth,
      inject: [ADMIN_AUTH_SERVICES]
    },
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard,
    AdminReauthGuard,
    AdminAuthCleanupJob
  ],
  exports: [
    ADMIN_AUTH_ENGINE,
    ADMIN_AUTH_SETTINGS,
    ADMIN_REAUTH_SERVICE,
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard,
    AdminReauthGuard
  ]
})
export class AdminAuthModule {}
