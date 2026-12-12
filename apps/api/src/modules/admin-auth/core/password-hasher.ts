import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Argon2id password hashing for administrator accounts.
 *
 * Merchant passwords stay with Better Auth (scrypt). Administrator credentials
 * guard the whole platform, so they use Argon2id with the OWASP baseline
 * (m=19 MiB, t=2, p=1) through Node's native implementation — no third-party
 * native module. Hashes are stored in the standard PHC string format so they
 * stay portable to any compliant verifier.
 */
export interface Argon2Params {
  memoryKiB: number;
  passes: number;
  parallelism: number;
}

export const DEFAULT_ARGON2_PARAMS: Argon2Params = { memoryKiB: 19_456, passes: 2, parallelism: 1 };

const SALT_BYTES = 16;
const TAG_BYTES = 32;
/** Inputs above this are refused before hashing to bound CPU/memory per request. */
export const MAX_PASSWORD_BYTES = 1024;

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

function assertNativeArgon2(): void {
  if (typeof argon2 !== 'function') {
    throw new Error('Admin authentication requires Node.js >= 24.7 (native crypto.argon2)');
  }
}

function derive(password: string, salt: Buffer, params: Argon2Params, tagLength: number) {
  return new Promise<Buffer>((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: Buffer.from(password, 'utf8'),
        nonce: salt,
        parallelism: params.parallelism,
        tagLength,
        memory: params.memoryKiB,
        passes: params.passes
      },
      (error, key) => (error ? reject(error) : resolve(Buffer.from(key)))
    );
  });
}

const b64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

export class PasswordHasher {
  constructor(private readonly params: Argon2Params = DEFAULT_ARGON2_PARAMS) {
    assertNativeArgon2();
  }

  async hash(password: string): Promise<string> {
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      throw new Error('Password exceeds the maximum length');
    }
    const salt = randomBytes(SALT_BYTES);
    const tag = await derive(password, salt, this.params, TAG_BYTES);
    const { memoryKiB: m, passes: t, parallelism: p } = this.params;
    return `$argon2id$v=19$m=${m},t=${t},p=${p}$${b64(salt)}$${b64(tag)}`;
  }

  /** Constant-time verification. Malformed hashes verify as false, never throw. */
  async verify(stored: string, password: string): Promise<boolean> {
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return false;
    const match = PHC.exec(stored);
    if (!match) return false;
    const params: Argon2Params = {
      memoryKiB: Number(match[1]),
      passes: Number(match[2]),
      parallelism: Number(match[3])
    };
    const salt = Buffer.from(match[4], 'base64');
    const expected = Buffer.from(match[5], 'base64');
    if (expected.length < 16 || salt.length < 8) return false;
    const actual = await derive(password, salt, params, expected.length);
    return timingSafeEqual(actual, expected);
  }

  /** True when a stored hash uses weaker parameters than the current policy. */
  needsRehash(stored: string): boolean {
    const match = PHC.exec(stored);
    if (!match) return true;
    return (
      Number(match[1]) < this.params.memoryKiB ||
      Number(match[2]) < this.params.passes ||
      Number(match[3]) !== this.params.parallelism
    );
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * A real hash of a random value, computed once. Verifying against it when an
 * email is unknown keeps response time indistinguishable from a wrong password.
 */
export function dummyPasswordHash(hasher: PasswordHasher): Promise<string> {
  if (!dummyHash) dummyHash = hasher.hash(randomBytes(32).toString('base64url'));
  return dummyHash;
}
