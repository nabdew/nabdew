import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import logger from '../../../shared/logger';
import type { AdminAuthServices } from './admin-auth.config';
import { purgeExpiredAdminAuthState } from './admin-auth.prisma-store';
import { ADMIN_AUTH_SERVICES } from './admin-auth.tokens';

/**
 * Periodic housekeeping: deletes challenges, reauth grants, throttle rows and
 * long-dead sessions. It is storage hygiene only — expiry is enforced on every
 * request by AdminAuthEngine.authenticate, whether or not this has run.
 *
 * Each delete is idempotent, so running it on several API instances at once
 * is safe. `ADMIN_AUTH_CLEANUP_INTERVAL_MINUTES=0` disables it (e.g. when an
 * external scheduler runs `pnpm admin purge` instead).
 */
@Injectable()
export class AdminAuthCleanupJob implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  constructor(@Inject(ADMIN_AUTH_SERVICES) private readonly services: AdminAuthServices) {}

  onModuleInit(): void {
    const minutes = this.services.cleanupIntervalMinutes;
    if (minutes <= 0) return;
    this.timer = setInterval(() => void this.run(), minutes * 60_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      const removed = await purgeExpiredAdminAuthState();
      logger.info('Admin auth cleanup', removed);
    } catch (error) {
      logger.warn('Admin auth cleanup failed; will retry next interval', {
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
}
