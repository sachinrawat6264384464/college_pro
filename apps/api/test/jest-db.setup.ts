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

process.env.NODE_ENV = 'test';
process.env.NOTIFICATION_SCHEDULERS_ENABLED = 'false';
process.env.SKIP_DB_CONNECT = 'false';
process.env.MAIL_TRANSPORT = 'console';
