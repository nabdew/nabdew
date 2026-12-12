import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { PasswordHasher } from './password-hasher';
import { SecretBox } from './secret-box';
import { fingerprint, hashToken, isWellFormedToken, newToken, normalizeEmail } from './tokens';
import { base32Decode, base32Encode, hotp, otpauthUri, timeStep, verifyTotp } from './totp';

const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

test('HOTP matches the RFC 4226 appendix D test vectors', () => {
  const expected = [
    '755224',
    '287082',
    '359152',
    '969429',
    '338314',
    '254676',
    '287922',
    '162583',
    '399871',
    '520489'
  ];
  expected.forEach((code, counter) => assert.equal(hotp(RFC_SECRET, counter), code));
});

test('TOTP matches the RFC 6238 appendix B SHA-1 test vectors', () => {
  const vectors: Array<[number, string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130']
  ];
  for (const [seconds, code] of vectors) {
    assert.equal(hotp(RFC_SECRET, timeStep(seconds * 1000), 8), code);
  }
});

test('base32 round-trips and decodes the RFC test secret', () => {
  const secret = randomBytes(20);
  assert.deepEqual(base32Decode(base32Encode(secret)), secret);
  assert.equal(base32Encode(RFC_SECRET), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
});

test('verifyTotp accepts ±1 step of drift and nothing beyond', () => {
  const secret = randomBytes(20);
  const now = Date.UTC(2026, 11, 12, 12, 0, 15);
  const step = timeStep(now);
  assert.deepEqual(verifyTotp(secret, hotp(secret, step), now), { ok: true, step });
  assert.equal(verifyTotp(secret, hotp(secret, step - 1), now).ok, true);
  assert.equal(verifyTotp(secret, hotp(secret, step + 1), now).ok, true);
  assert.equal(verifyTotp(secret, hotp(secret, step - 2), now).ok, false);
  assert.equal(verifyTotp(secret, hotp(secret, step + 2), now).ok, false);
});

test('verifyTotp rejects replays of an already-used step and malformed codes', () => {
  const secret = randomBytes(20);
  const now = Date.now();
  const step = timeStep(now);
  const code = hotp(secret, step);
  assert.equal(verifyTotp(secret, code, now, step).ok, false);
  assert.equal(verifyTotp(secret, hotp(secret, step - 1), now, step - 1).ok, false);
  assert.equal(verifyTotp(secret, code, now, step - 1).ok, true);
  for (const bad of ['', '12345', '1234567', 'abcdef', ' 123456', '12 456']) {
    assert.equal(verifyTotp(secret, bad, now).ok, false);
  }
});

test('otpauth URI carries the issuer, account and standard parameters', () => {
  const uri = new URL(otpauthUri(RFC_SECRET, 'Nabdew Admin', 'ops@nabdew.com'));
  assert.equal(uri.protocol, 'otpauth:');
  assert.equal(uri.searchParams.get('secret'), base32Encode(RFC_SECRET));
  assert.equal(uri.searchParams.get('issuer'), 'Nabdew Admin');
  assert.equal(uri.searchParams.get('digits'), '6');
  assert.equal(uri.searchParams.get('period'), '30');
  assert.match(decodeURIComponent(uri.pathname), /Nabdew Admin:ops@nabdew\.com$/);
});

test('SecretBox encrypts with AAD binding and supports key rotation', () => {
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  const plaintext = randomBytes(20);

  const before = new SecretBox(oldKey);
  const sealed = before.seal(plaintext, 'admin:a');
  assert.ok(!sealed.includes(plaintext.toString('base64url')));
  assert.deepEqual(before.open(sealed, 'admin:a'), plaintext);
  assert.throws(() => before.open(sealed, 'admin:b'), 'ciphertext must not open for another admin');

  const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
  assert.throws(() => before.open(tampered, 'admin:a'));

  const rotated = new SecretBox(newKey, [oldKey]);
  assert.deepEqual(rotated.open(sealed, 'admin:a'), plaintext);
  assert.equal(rotated.needsReseal(sealed), true);
  assert.equal(rotated.needsReseal(rotated.seal(plaintext, 'admin:a')), false);
  assert.throws(() => new SecretBox(newKey).open(sealed, 'admin:a'), /Unknown secret key id/);
  assert.throws(() => new SecretBox(randomBytes(16)), /32 bytes/);
});

test('Argon2id hashes in PHC format, verifies, and rejects wrong or malformed input', async () => {
  const hasher = new PasswordHasher({ memoryKiB: 8192, passes: 1, parallelism: 1 });
  const hash = await hasher.hash('Correct-Horse-9!');
  assert.match(hash, /^\$argon2id\$v=19\$m=8192,t=1,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
  assert.notEqual(hash, await hasher.hash('Correct-Horse-9!'), 'salted');
  assert.equal(await hasher.verify(hash, 'Correct-Horse-9!'), true);
  assert.equal(await hasher.verify(hash, 'correct-horse-9!'), false);
  assert.equal(await hasher.verify('not-a-hash', 'x'), false);
  assert.equal(await hasher.verify(hash, 'x'.repeat(2000)), false);
  assert.equal(new PasswordHasher().needsRehash(hash), true);
});

test('tokens are 256-bit base64url, hashed one-way, and emails normalise', () => {
  const token = newToken();
  assert.equal(isWellFormedToken(token), true);
  assert.equal(isWellFormedToken(`${token}x`), false);
  assert.equal(hashToken(token).length, 64);
  assert.notEqual(hashToken(token), token);
  assert.notEqual(newToken(), token);
  assert.equal(normalizeEmail('  Ops@Nabdew.COM '), 'ops@nabdew.com');
  assert.notEqual(fingerprint('k1', 'email', 'a'), fingerprint('k2', 'email', 'a'));
  assert.notEqual(fingerprint('k1', 'email', 'a'), fingerprint('k1', 'ip', 'a'));
});
