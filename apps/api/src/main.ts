import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { connectDatabase, disconnectDatabase } from '../shared/database';
import { requireEnv } from '../shared/env';
import logger from '../shared/logger';
import { createNestApp } from './framework/bootstrap';

export interface StartedApplication {
  app: INestApplication;
  port: number;
  stop: () => Promise<void>;
}

/**
 * Process entrypoint. Environment is validated before the database is touched
 * so a bad checkout fails with one actionable line instead of a stack trace.
 */
export async function start(port = Number(process.env.PORT || 3001)): Promise<StartedApplication> {
  requireEnv(
    ['DATABASE_URL', 'BETTER_AUTH_SECRET', 'ADMIN_AUTH_SECRET', 'ADMIN_MFA_ENCRYPTION_KEY'],
    {
      serviceName: 'nabdew-api'
    }
  );
  await connectDatabase();

  const app = await createNestApp();
  await app.listen(port);

  logger.info(`Nabdew API listening on http://localhost:${port}/api/v1`);

  let stopping: Promise<void> | null = null;
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    stopping = (async () => {
      await app.close();
      await disconnectDatabase();
    })();
    return stopping;
  };

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void stop().then(() => process.exit(0));
    });
  }

  return { app, port, stop };
}

if (require.main === module) {
  start().catch((error: unknown) => {
    logger.error('API startup failed', {
      message: error instanceof Error ? error.message : String(error)
    });
    process.exit(1);
  });
}
