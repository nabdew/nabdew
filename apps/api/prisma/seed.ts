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
 * state (verified, active).
 *
 * Only merchant fixtures are seeded. Platform administrators are a separate
 * identity with mandatory MFA and are never seeded with a known password:
 * create one with `pnpm admin create --email … --name …`.
 */
interface SeedAccount {
  email: string;
  password: string;
  name: string;
}

const accounts: SeedAccount[] = [
  {
    email: 'demo@nabdew.local',
    password: process.env.DEMO_USER_PASSWORD || 'NabdewDemo!2026',
    name: 'Demo Member'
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
  // sign-ups. Real accounts still have to click the emailed link. The merchant
  // `role` is pinned to 'user': it grants no administrative access either way.
  await prisma.authUser.update({
    where: { id: authUser.id },
    data: { emailVerified: true }
  });

  await prisma.user.upsert({
    where: { id: authUser.id },
    update: { role: 'user', isActive: true, isVerified: true },
    create: {
      id: authUser.id,
      email: account.email,
      name: account.name,
      role: 'user',
      isActive: true,
      isVerified: true,
      profile: { create: {} }
    }
  });

  logger.info(existing ? 'Seed account refreshed' : 'Seed account created', {
    email: account.email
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
    accounts: accounts.map((account) => account.email),
    next: 'Create an administrator with: pnpm admin create --email <email> --name <name>'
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
