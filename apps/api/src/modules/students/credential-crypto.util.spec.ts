import {
  decryptIssuedPassword,
  encryptIssuedPassword,
  generateReadableTempPassword,
} from './credential-crypto.util';

describe('credential-crypto.util', () => {
  it('encrypts and decrypts temporary onboarding passwords using AES-256-GCM', () => {
    const secret = 'test-vault-secret-minimum-32-chars!';
    const plain = 'Cms@84kM2pQx!';
    const encrypted = encryptIssuedPassword(plain, secret);

    expect(encrypted).toMatch(/^v1:/);
    expect(encrypted).not.toContain(plain);
    expect(decryptIssuedPassword(encrypted, secret)).toBe(plain);
    expect(decryptIssuedPassword(encrypted, 'wrong-secret')).toBeNull();
    const [prefix = '', ivPart = '', cipherPart = '', ...rest] = encrypted.split(':');
    const tamperedSegment = `${cipherPart.charAt(0) === 'A' ? 'B' : 'A'}${cipherPart.slice(1)}`;
    const tampered = [prefix, ivPart, tamperedSegment, ...rest].join(':');
    expect(decryptIssuedPassword(tampered, secret)).toBeNull();
    expect(decryptIssuedPassword(null, secret)).toBeNull();
  });

  it('generates strong readable temporary passwords compliant with password rules', () => {
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/;
    const samples = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const candidate = generateReadableTempPassword();
      expect(candidate).toMatch(regex);
      samples.add(candidate);
    }
    expect(samples.size).toBeGreaterThan(15);
  });
});
