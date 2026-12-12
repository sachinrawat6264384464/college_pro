process.env.NODE_ENV = 'test';
process.env.SKIP_DB_CONNECT = 'true';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5432/cms_test?pgbouncer=true';
process.env.DIRECT_URL =
  process.env.DIRECT_URL ?? 'postgresql://postgres:postgres@localhost:5432/cms_test';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-minimum-32-characters-long';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-minimum-32-characters-long';
process.env.MAIL_TRANSPORT = 'console';
process.env.APP_WEB_URL = 'http://localhost:3000';
