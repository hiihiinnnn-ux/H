import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derive(password, salt, 64) as Buffer).toString('hex')}`;
}

export async function passwordMatches(password: string, hash: string | undefined) {
  const [salt, stored] = (hash ?? '').split(':');
  const valid = Boolean(salt && stored?.length === 128);
  const result = await derive(password, valid ? salt! : 'darb-account-lookup-dummy', 64) as Buffer;
  return timingSafeEqual(result, valid ? Buffer.from(stored!, 'hex') : Buffer.alloc(64)) && valid;
}

function encryptionKey() {
  const key = Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64');
  if (key.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must encode 32 bytes');
  return key;
}
export function seal(secret: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  const encrypted = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}
export function unseal(value: string) {
  const bytes = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}
export function base32(data: Buffer) {
  let bits = 0;
  let value = 0;
  let result = '';
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value >>> bits) & 31];
    }
  }
  if (bits) result += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value << (5 - bits)) & 31];
  return result;
}
export function totpCounter(secret: Buffer, code: string, now = Date.now()) {
  const step = Math.floor(now / 30_000);
  for (const counter of [step, step - 1, step + 1]) {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(counter));
    const digest = createHmac('sha1', secret).update(buffer).digest();
    const offset = digest[19]! & 15;
    const expected = String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return counter;
  }
  return null;
}
