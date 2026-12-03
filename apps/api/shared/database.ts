import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import logger from './logger';

/**
 * PostgreSQL access for the whole product.
 *
 * The client is created lazily so tests and scripts can point DATABASE_URL at a
 * database before the first query. Prisma 7 uses a driver adapter, so the pool
 * is owned by node-postgres.
 */
let client: PrismaClient | undefined;

function connectionString(): string {
  return process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5433/nabdew';
}

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: connectionString(),
    max: Number(process.env.DATABASE_POOL_MAX || 10),
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000
  });
  return new PrismaClient({ adapter });
}

export function prismaClient(): PrismaClient {
  if (!client) client = createClient();
  return client;
}

/**
 * Prisma client for modules that import `prisma` directly. The lazy proxy keeps
 * module-evaluation time independent from DATABASE_URL.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const instance = prismaClient() as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(instance, property, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  }
});

export async function connectDatabase(): Promise<void> {
  const instance = prismaClient();
  try {
    await instance.$queryRaw`SELECT 1`;
    logger.info('Connected to PostgreSQL');
  } catch (error) {
    logger.error('Failed to connect to PostgreSQL', error);
    throw error;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (!client) return;
  try {
    await client.$disconnect();
    logger.info('Disconnected from PostgreSQL');
  } finally {
    client = undefined;
  }
}

export async function isConnectedToDatabase(): Promise<boolean> {
  if (!client) return false;
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
