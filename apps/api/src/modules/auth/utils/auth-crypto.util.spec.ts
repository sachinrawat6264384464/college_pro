import {
  generateOpaqueToken,
  hashPassword,
  hashSessionSecret,
  sha256Hex,
  verifyDummyPassword,
  verifyPassword,
  verifySessionSecret,
} from './auth-crypto.util';

describe('auth-crypto.util', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const hash = await hashPassword('StrongPass@2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongPass@2026')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass@2026')).toBe(false);
  });

  it('hashes and verifies refresh session secrets safely', async () => {
    const secretHash = await hashSessionSecret('jwt-refresh-token-sample');
    expect(secretHash.startsWith('$argon2id$')).toBe(true);
    expect(await verifySessionSecret(secretHash, 'jwt-refresh-token-sample')).toBe(true);
    expect(await verifySessionSecret(secretHash, 'other-token')).toBe(false);
    await expect(verifyDummyPassword('any-password')).resolves.toBeUndefined();
  });

  it('produces deterministic SHA-256 hex digests and unique opaque tokens', () => {
    const tokenA = generateOpaqueToken(32);
    const tokenB = generateOpaqueToken(32);
    expect(tokenA).not.toBe(tokenB);
    expect(sha256Hex(tokenA)).toHaveLength(64);
    expect(sha256Hex(tokenA)).toBe(sha256Hex(tokenA));
  });
});
