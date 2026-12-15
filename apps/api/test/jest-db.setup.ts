import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^"(.*)"$/, '$1');
    // Override any ambient shell env vars (e.g., global pooled.db.prisma.io) with apps/api/.env
    process.env[key] = val;
  }
}

if (process.env.DATABASE_URL) {
  const dbUrl = new URL(process.env.DATABASE_URL);
  if (!dbUrl.searchParams.has('connect_timeout')) {
    dbUrl.searchParams.set('connect_timeout', '30');
  }
  if (!dbUrl.searchParams.has('pool_timeout')) {
    dbUrl.searchParams.set('pool_timeout', '30');
  }
  process.env.DATABASE_URL = dbUrl.toString();
}

process.env.NODE_ENV = 'test';
process.env.NOTIFICATION_SCHEDULERS_ENABLED = 'false';
process.env.SKIP_DB_CONNECT = 'false';
process.env.MAIL_TRANSPORT = 'console';
