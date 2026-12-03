import 'dotenv/config';
import { connectDatabase, disconnectDatabase, prismaClient } from '../shared/database';
import { getAuth } from '../shared/betterAuth';
import logger from '../shared/logger';

/**
 * Development seed.
 *
 * Accounts are created through Better Auth so password hashing, the auth user
 * row and the domain user hook all run exactly as they do for a real sign-up.
 * The script is idempotent: existing accounts are only brought back to a known
 * state (verified, and admin for the admin account).
 */
interface SeedAccount {
  email: string;
  password: string;
  name: string;
  role: 'user' | 'admin';
}

const accounts: SeedAccount[] = [
  {
    email: (process.env.ADMIN_EMAIL || 'admin@nabdew.local').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'NabdewAdmin!2026',
    name: 'Nabdew Admin',
    role: 'admin'
  },
  {
    email: 'demo@nabdew.local',
    password: process.env.DEMO_USER_PASSWORD || 'NabdewDemo!2026',
    name: 'Demo Member',
    role: 'user'
  }
];

async function seedAccount(auth: Awaited<ReturnType<typeof getAuth>>, account: SeedAccount) {
  const prisma = prismaClient();
  const existing = await prisma.authUser.findUnique({ where: { email: account.email } });

  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        email: account.email,
        password: account.password,
        name: account.name
      }
    });
  }

  const authUser = await prisma.authUser.findUniqueOrThrow({ where: { email: account.email } });

  // Seeded accounts skip the inbox: they are development fixtures, not real
  // sign-ups. Real accounts still have to click the emailed link.
  await prisma.authUser.update({
    where: { id: authUser.id },
    data: { emailVerified: true }
  });

  await prisma.user.upsert({
    where: { id: authUser.id },
    update: { role: account.role, isActive: true, isVerified: true },
    create: {
      id: authUser.id,
      email: account.email,
      name: account.name,
      role: account.role,
      isActive: true,
      isVerified: true,
      profile: { create: {} }
    }
  });

  logger.info(existing ? 'Seed account refreshed' : 'Seed account created', {
    email: account.email,
    role: account.role
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed a production database');
  }

  await connectDatabase();
  const auth = await getAuth();

  for (const account of accounts) {
    await seedAccount(auth, account);
  }

  logger.info('Seed complete', {
    accounts: accounts.map((account) => `${account.email} (${account.role})`)
  });

  await disconnectDatabase();
}

main().catch(async (error: unknown) => {
  logger.error('Seed failed', {
    message: error instanceof Error ? error.message : String(error)
  });
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
