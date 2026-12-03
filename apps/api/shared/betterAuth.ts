import { betterAuth } from 'better-auth';
import { prismaAdapter } from '@better-auth/prisma-adapter';
import { createAuthMiddleware, APIError } from 'better-auth/api';
import type { IncomingHttpHeaders } from 'node:http';
import { prisma, prismaClient } from './database';
import { newId } from './ids';
import { trustedOrigins } from './env';
import { sendMail, type MailMessage } from './mail';

/**
 * One Better Auth definition, shared by both processes.
 *
 * Next.js hosts the HTTP handler at /api/auth/*; the Nest API never signs users
 * in, it only resolves the session cookie against the same database. Keeping a
 * single definition means cookies, password policy and rate limits cannot drift
 * between the two apps.
 */

export type AuthInstance = Awaited<ReturnType<typeof createAuth>>;

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,128}$/;

export interface CreateAuthOptions {
  sendMail?: (message: MailMessage) => Promise<void>;
  baseURL?: string;
}

function resolveBaseUrl(baseURL?: string): string {
  return (
    baseURL ||
    process.env.BETTER_AUTH_URL ||
    process.env.APP_URL ||
    'http://localhost:3000'
  );
}

function assertSecret(secret: string | undefined): string {
  if (!secret || secret.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must contain at least 32 characters');
  }
  return secret;
}

export async function createAuth({ sendMail: deliver, baseURL }: CreateAuthOptions = {}) {
  const resolvedBaseUrl = resolveBaseUrl(baseURL);
  const secret = assertSecret(process.env.BETTER_AUTH_SECRET);
  const mail = deliver || sendMail;

  if (
    process.env.NODE_ENV === 'production' &&
    new URL(resolvedBaseUrl).protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(new URL(resolvedBaseUrl).hostname)
  ) {
    throw new Error('Production authentication requires HTTPS');
  }

  return betterAuth({
    appName: 'Nabdew',
    baseURL: resolvedBaseUrl,
    basePath: '/api/auth',
    secret,
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    trustedOrigins: trustedOrigins(),
    user: { modelName: 'AuthUser' },
    account: { modelName: 'AuthAccount' },
    verification: { modelName: 'AuthVerification' },
    session: {
      modelName: 'AuthSession',
      expiresIn: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      cookieCache: { enabled: false }
    },
    advanced: {
      useSecureCookies: new URL(resolvedBaseUrl).protocol === 'https:',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      database: { generateId: () => newId() }
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) =>
        mail({
          to: user.email,
          subject: 'Reset your Nabdew password',
          text: `Use this link to choose a new password: ${url}`
        })
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: async ({ user, url }) =>
        mail({
          to: user.email,
          subject: 'Verify your Nabdew email',
          text: `Welcome to Nabdew. Verify your email: ${url}`
        }),
      afterEmailVerification: async (user): Promise<void> => {
        await prisma.user.updateMany({
          where: { id: user.id },
          data: { isVerified: true }
        });
      }
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (['/sign-up/email', '/reset-password', '/change-password'].includes(ctx.path)) {
          const password = ctx.body?.newPassword || ctx.body?.password;
          if (password && !PASSWORD_PATTERN.test(String(password))) {
            throw new APIError('BAD_REQUEST', {
              message:
                'Password must be 12+ characters and include uppercase, lowercase, a number and a symbol'
            });
          }
        }
        if (ctx.path === '/sign-in/email') {
          const account = await prisma.user.findUnique({
            where: {
              email: String(ctx.body?.email || '')
                .toLowerCase()
                .trim()
            },
            select: { isActive: true }
          });
          if (account && account.isActive === false) {
            throw new APIError('FORBIDDEN', { message: 'This account is deactivated' });
          }
        }
      })
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const now = new Date();
            // The auth id becomes the domain user id so every userId reference
            // stays stable for the life of the account.
            await prisma.user.upsert({
              where: { id: user.id },
              update: {},
              create: {
                id: user.id,
                email: user.email,
                name: user.name,
                role: 'user',
                isActive: true,
                isVerified: user.emailVerified,
                createdAt: now,
                updatedAt: now,
                profile: { create: {} }
              }
            });
          }
        }
      },
      session: {
        create: {
          before: async (session) => {
            const user = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { id: true, isActive: true }
            });
            if (!user || user.isActive === false) return false;
            await prisma.user.update({
              where: { id: user.id },
              data: { lastLogin: new Date() }
            });
            return { data: session };
          }
        }
      }
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      modelName: 'AuthRateLimit',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 3 },
        '/request-password-reset': { window: 60, max: 3 }
      }
    },
    logger: { disabled: true }
  });
}

let singleton: Promise<AuthInstance> | undefined;

export async function getAuth(): Promise<AuthInstance> {
  if (!singleton) {
    singleton = (async () => {
      await prismaClient().$queryRaw`SELECT 1`;
      return createAuth();
    })().catch((error) => {
      singleton = undefined;
      throw error;
    });
  }
  return singleton;
}

export async function closeAuth(): Promise<void> {
  singleton = undefined;
}

export interface Identity {
  userId: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  isAdmin: boolean;
  isActive: boolean;
  isVerified: boolean;
  createdAt: Date;
}

function toHeaders(input: Headers | IncomingHttpHeaders): Headers {
  if (input instanceof Headers) return new Headers(input);
  return new Headers(
    Object.fromEntries(Object.entries(input).map(([key, value]) => [key, String(value)]))
  );
}

/**
 * Resolve the Better Auth session cookie into Nabdew's domain identity.
 * Returns null for missing sessions and for accounts that were deactivated.
 */
export async function resolveIdentity(headers: Headers | IncomingHttpHeaders, auth?: AuthInstance) {
  const instance = auth || (await getAuth());
  const session = await instance.api.getSession({
    headers: toHeaders(headers),
    query: { disableCookieCache: true }
  });
  if (!session) return null;

  const domain = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      isVerified: true,
      createdAt: true
    }
  });
  if (!domain || domain.isActive === false) return null;

  const identity: Identity = {
    userId: String(domain.id),
    email: domain.email,
    name: domain.name || session.user.name || 'Member',
    role: domain.role,
    isAdmin: domain.role === 'admin',
    isActive: domain.isActive,
    isVerified: domain.isVerified,
    createdAt: domain.createdAt
  };

  return { ...session, domain, identity };
}
