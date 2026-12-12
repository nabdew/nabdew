import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM envelope for MFA secrets at rest.
 *
 * Format: `v1.<keyId>.<iv>.<tag>.<ciphertext>` (base64url parts). The key id
 * lets a previous key keep decrypting during rotation. The caller passes
 * associated data (the admin id), so a ciphertext copied onto another account
 * row fails authentication instead of decrypting.
 */
export class SecretBox {
  private readonly keys = new Map<string, Buffer>();
  private readonly primaryId: string;

  constructor(primaryKey: Buffer, previousKeys: Buffer[] = []) {
    for (const key of [primaryKey, ...previousKeys]) {
      if (key.length !== 32) throw new Error('MFA encryption keys must be exactly 32 bytes');
    }
    this.primaryId = SecretBox.keyId(primaryKey);
    this.keys.set(this.primaryId, primaryKey);
    for (const key of previousKeys) this.keys.set(SecretBox.keyId(key), key);
  }

  /** Parse base64 (or base64url) key material from the environment. */
  static parseKey(value: string | undefined, name: string): Buffer {
    if (!value) throw new Error(`${name} is required`);
    const key = Buffer.from(value.trim(), 'base64');
    if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64 encoded`);
    return key;
  }

  static keyId(key: Buffer): string {
    return createHash('sha256').update(key).digest('hex').slice(0, 12);
  }

  seal(plaintext: Buffer, associatedData: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.primaryId)!, iv);
    cipher.setAAD(Buffer.from(associatedData, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', this.primaryId, iv, tag, ciphertext]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  open(sealed: string, associatedData: string): Buffer {
    const parts = sealed.split('.');
    if (parts.length !== 5 || parts[0] !== 'v1') throw new Error('Unsupported secret format');
    const key = this.keys.get(parts[1]);
    if (!key) throw new Error('Unknown secret key id');
    const [iv, tag, ciphertext] = parts.slice(2).map((part) => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(associatedData, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  /** True when the value was sealed with a key other than the primary one. */
  needsReseal(sealed: string): boolean {
    return sealed.split('.')[1] !== this.primaryId;
  }
}
