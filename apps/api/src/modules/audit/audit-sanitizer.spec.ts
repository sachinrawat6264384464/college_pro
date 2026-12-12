import { sanitizeAuditPayload } from './audit-sanitizer';

describe('sanitizeAuditPayload', () => {
  it('redacts sensitive fields recursively including arrays and nested objects', () => {
    const input = {
      email: 'student@college.edu',
      passwordHash: 'argon2-secret-hash',
      nested: {
        refreshToken: 'rt-123',
        apiKey: 'key-456',
        role: 'STUDENT',
      },
      tokens: [{ tokenHash: 'abc', id: '1' }],
    };

    const result = sanitizeAuditPayload(input) as Record<string, unknown>;
    expect(result.email).toBe('student@college.edu');
    expect(result.passwordHash).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).refreshToken).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).apiKey).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).role).toBe('STUDENT');
    expect(((result.tokens as Array<Record<string, unknown>>)[0] ?? {}).tokenHash).toBe('[REDACTED]');
    expect(((result.tokens as Array<Record<string, unknown>>)[0] ?? {}).id).toBe('1');
  });

  it('converts Date and BigInt safely and returns undefined for null/undefined', () => {
    expect(sanitizeAuditPayload(undefined)).toBeUndefined();
    expect(sanitizeAuditPayload(null)).toBeUndefined();

    const date = new Date('2026-12-13T00:00:00.000Z');
    const result = sanitizeAuditPayload({ timestamp: date, count: BigInt(42) }) as Record<
      string,
      unknown
    >;
    expect(result.timestamp).toBe('2026-12-13T00:00:00.000Z');
    expect(result.count).toBe('42');
  });
});
