import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto';

const CIPHER_ALGO = 'aes-256-gcm';
const CIPHER_PREFIX = 'v1:';
const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SPECIAL_CHARS = '@#$%&*!';
const ALL_CHARS = `${UPPER_CHARS}${LOWER_CHARS}${DIGIT_CHARS}`;

function deriveVaultKey(secretOverride?: string): Buffer {
  const secret =
    secretOverride ||
    process.env.CREDENTIAL_VAULT_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'cms-local-dev-credential-vault-key';
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptIssuedPassword(plainPassword: string, secretOverride?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(CIPHER_ALGO, deriveVaultKey(secretOverride), iv);
  const encrypted = Buffer.concat([cipher.update(plainPassword, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptIssuedPassword(
  encoded: string | null | undefined,
  secretOverride?: string,
): string | null {
  if (!encoded || !encoded.startsWith(CIPHER_PREFIX)) {
    return null;
  }
  const parts = encoded.slice(CIPHER_PREFIX.length).split(':');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const iv = Buffer.from(parts[0]!, 'base64');
    const authTag = Buffer.from(parts[1]!, 'base64');
    const ciphertext = Buffer.from(parts[2]!, 'base64');
    const decipher = createDecipheriv(CIPHER_ALGO, deriveVaultKey(secretOverride), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function generateReadableTempPassword(): string {
  const chars = [
    UPPER_CHARS[randomInt(UPPER_CHARS.length)]!,
    LOWER_CHARS[randomInt(LOWER_CHARS.length)]!,
    DIGIT_CHARS[randomInt(DIGIT_CHARS.length)]!,
    SPECIAL_CHARS[randomInt(SPECIAL_CHARS.length)]!,
  ];
  while (chars.length < 10) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]!);
  }
  // Fisher-Yates shuffle for uniform character placement
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return `Cms@${chars.join('')}`;
}
