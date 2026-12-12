import 'dotenv/config';
import { randomInt } from 'node:crypto';
import { userInfo } from 'node:os';
import { parseArgs } from 'node:util';
import { connectDatabase, disconnectDatabase, prisma } from '../shared/database';
import { newId } from '../shared/ids';
import { isStrongPassword } from '../shared/password';
import {
  PrismaAdminAuditSink,
  purgeExpiredAdminAuthState
} from '../src/modules/admin-auth/admin-auth.prisma-store';
import { PasswordHasher } from '../src/modules/admin-auth/core/password-hasher';
import { normalizeEmail } from '../src/modules/admin-auth/core/tokens';
import {
  ADMIN_ROLES,
  ADMIN_STATUSES,
  type AdminRole,
  type AdminStatus,
  type AuditEntry
} from '../src/modules/admin-auth/core/types';

/**
 * Operator CLI for administrator accounts — the only way one is created.
 *
 * Run it from a trusted shell with production credentials (for example a
 * one-off job in the deploy environment). Nothing here is reachable over HTTP.
 *
 *   pnpm admin create --email ops@nabdew.com --name "Ops Lead" [--role admin] [--enroll-hours 72]
 *   pnpm admin reset-mfa --email ops@nabdew.com [--enroll-hours 72]
 *   pnpm admin reset-password --email ops@nabdew.com
 *   pnpm admin set-status --email ops@nabdew.com --status suspended|disabled|active
 *   pnpm admin list
 *   pnpm admin purge
 *
 * Passwords are generated, printed once, and never accepted as arguments so
 * they cannot end up in shell history or process listings.
 */

const USAGE = `Usage: pnpm admin <create|reset-mfa|reset-password|set-status|list|purge> [options]
  --email <email>          administrator email
  --name <name>            display name (create)
  --role <role>            ${ADMIN_ROLES.join(' | ')} (create, default admin)
  --status <status>        active | suspended | disabled (set-status)
  --enroll-hours <hours>   MFA enrollment window, 1-168 (create, reset-mfa; default 72)`;

const actor = `cli:${(() => {
  try {
    return userInfo().username;
  } catch {
    return 'unknown';
  }
})()}`;

const audit = new PrismaAdminAuditSink();
const record = (entry: Omit<AuditEntry, 'at' | 'actor' | 'outcome'>) =>
  audit.record({ ...entry, outcome: 'success', actor, at: new Date() });

function fail(message: string): never {
  console.error(`✖ ${message}\n\n${USAGE}`);
  process.exit(1);
}

function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
  for (;;) {
    let password = '';
    for (let i = 0; i < 24; i += 1) password += alphabet[randomInt(alphabet.length)];
    if (isStrongPassword(password)) return password;
  }
}

function enrollmentDeadline(hoursArg: string | undefined): Date {
  const hours = hoursArg === undefined ? 72 : Number(hoursArg);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) fail('--enroll-hours must be 1-168');
  return new Date(Date.now() + hours * 3600_000);
}

async function findAdmin(emailArg: string | undefined) {
  if (!emailArg) fail('--email is required');
  const admin = await prisma.adminAccount.findUnique({
    where: { email: normalizeEmail(emailArg) }
  });
  if (!admin) fail(`No administrator with email ${normalizeEmail(emailArg)}`);
  return admin;
}

async function revokeSessions(adminId: string, reason: string) {
  const { count } = await prisma.adminSession.updateMany({
    where: { adminId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason }
  });
  await prisma.adminAuthChallenge.updateMany({
    where: { adminId, consumedAt: null },
    data: { consumedAt: new Date() }
  });
  return count;
}

function printSecret(email: string, password: string, deadline?: Date) {
  console.log(`
  Administrator : ${email}
  Password      : ${password}
${deadline ? `  Enroll MFA by : ${deadline.toISOString()}\n` : ''}
  Shown once. Hand it over through an approved secure channel. The admin must
  sign in at the admin portal and enroll an authenticator app before the
  deadline; until then the account has no access.
`);
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string' },
      status: { type: 'string' },
      'enroll-hours': { type: 'string' }
    }
  });
  const command = positionals[0];
  if (!command) fail('A command is required');

  await connectDatabase();
  const hasher = new PasswordHasher();

  switch (command) {
    case 'create': {
      if (!values.email) fail('--email is required');
      const email = normalizeEmail(values.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail('Invalid email');
      const name = (values.name ?? '').trim();
      if (name.length < 2 || name.length > 80) fail('--name must be 2-80 characters');
      const role = (values.role ?? 'admin') as AdminRole;
      if (!ADMIN_ROLES.includes(role)) fail(`--role must be one of ${ADMIN_ROLES.join(', ')}`);
      if (await prisma.adminAccount.findUnique({ where: { email } })) {
        fail(`An administrator with email ${email} already exists`);
      }

      const password = generatePassword();
      const deadline = enrollmentDeadline(values['enroll-hours']);
      const admin = await prisma.adminAccount.create({
        data: {
          id: newId(),
          email,
          name,
          role,
          status: 'pending_mfa',
          passwordHash: await hasher.hash(password),
          mfaEnrollmentExpiresAt: deadline,
          createdBy: actor
        }
      });
      await record({ event: 'admin_provisioned', adminId: admin.id, reason: `role:${role}` });
      printSecret(email, password, deadline);
      break;
    }

    case 'reset-mfa': {
      const admin = await findAdmin(values.email);
      const deadline = enrollmentDeadline(values['enroll-hours']);
      await prisma.adminAccount.update({
        where: { id: admin.id },
        data: {
          status: admin.status === 'active' ? 'pending_mfa' : admin.status,
          mfaEnabled: false,
          mfaSecretEnc: null,
          mfaLastUsedStep: null,
          mfaEnrolledAt: null,
          mfaEnrollmentExpiresAt: deadline
        }
      });
      const revoked = await revokeSessions(admin.id, 'mfa_reset');
      await record({ event: 'admin_mfa_reset', adminId: admin.id });
      console.log(
        `✔ MFA reset for ${admin.email}; ${revoked} session(s) revoked. Enroll by ${deadline.toISOString()}.`
      );
      break;
    }

    case 'reset-password': {
      const admin = await findAdmin(values.email);
      const password = generatePassword();
      await prisma.adminAccount.update({
        where: { id: admin.id },
        data: { passwordHash: await hasher.hash(password), passwordChangedAt: new Date() }
      });
      await revokeSessions(admin.id, 'password_reset');
      await record({ event: 'admin_password_reset', adminId: admin.id });
      printSecret(admin.email, password);
      break;
    }

    case 'set-status': {
      const admin = await findAdmin(values.email);
      const status = values.status as AdminStatus;
      if (!ADMIN_STATUSES.includes(status) || status === 'pending_mfa') {
        fail('--status must be active, suspended or disabled');
      }
      if (status === 'active' && !(admin.mfaEnabled && admin.mfaSecretEnc)) {
        fail('An administrator can only be active after completing MFA enrollment (use reset-mfa)');
      }
      await prisma.adminAccount.update({ where: { id: admin.id }, data: { status } });
      const revoked = status === 'active' ? 0 : await revokeSessions(admin.id, `status_${status}`);
      await record({
        event: 'admin_status_changed',
        adminId: admin.id,
        reason: `${admin.status}->${status}`
      });
      console.log(`✔ ${admin.email}: ${admin.status} → ${status}; ${revoked} session(s) revoked.`);
      break;
    }

    case 'list': {
      const admins = await prisma.adminAccount.findMany({
        orderBy: { createdAt: 'asc' },
        select: {
          email: true,
          name: true,
          role: true,
          status: true,
          mfaEnabled: true,
          lastLoginAt: true
        }
      });
      console.table(admins);
      break;
    }

    case 'purge': {
      console.log('✔ Purged', await purgeExpiredAdminAuthState());
      break;
    }

    default:
      fail(`Unknown command: ${command}`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
