import type { Prisma } from '@prisma/client';

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'passwordhash',
  'refreshtoken',
  'refreshtokenhash',
  'accesstoken',
  'tokenhash',
  'secret',
  'apikey',
  'authorization',
  'cookie',
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_-]/g, '');
  return SENSITIVE_KEY_PATTERNS.some((pattern) => normalized.includes(pattern));
}

function sanitizeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[CIRCULAR]';
    }
    seen.add(value);
    const sanitized: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (entryValue === undefined) {
        continue;
      }
      sanitized[key] = isSensitiveKey(key) ? '[REDACTED]' : sanitizeValue(entryValue, seen);
    }
    return sanitized;
  }
  return String(value);
}

/**
 * Redacts credentials/secrets and normalizes values into Prisma-compatible JSON.
 */
export function sanitizeAuditPayload(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return sanitizeValue(value, new WeakSet<object>()) as Prisma.InputJsonValue;
}
