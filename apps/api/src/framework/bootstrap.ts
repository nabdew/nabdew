import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, type INestApplication, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './exception.filter';
import { trustedOrigins } from '../../shared/env';

/**
 * Nest is mounted under /api/v1 and never renders pages: Next owns the browser
 * surface and rewrites /api/v1/* here. CORS stays credential-aware so the web
 * app can be developed against the API directly when needed.
 *
 * `rootModule` exists so integration tests run the exact production pipeline
 * (pipes, filters, cookies, body limits) around test providers.
 */
export async function createNestApp(
  rootModule: Type<unknown> = AppModule
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(rootModule, {
    logger: ['error', 'warn']
  });

  // Client IPs feed admin rate limiting and audit. Only hops listed here may
  // set X-Forwarded-For; by default that is the local Next.js server.
  app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));
  app.useBodyParser('json', { limit: '64kb' });
  app.useBodyParser('urlencoded', { limit: '64kb', extended: false });
  app.disable('x-powered-by');
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    })
  );
  app.enableCors({
    origin: trustedOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  await app.init();
  return app;
}

/** `TRUST_PROXY`: "loopback" (default), a hop count, "false", or a comma-separated subnet list. */
export function trustProxySetting(value: string | undefined): boolean | number | string | string[] {
  const raw = (value ?? 'loopback').trim();
  if (raw === 'false' || raw === '') return false;
  if (raw === 'true') {
    throw new Error(
      'TRUST_PROXY=true would let any client spoof its IP; list the proxy hops instead'
    );
  }
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw.includes(',') ? raw.split(',').map((entry) => entry.trim()) : raw;
}
