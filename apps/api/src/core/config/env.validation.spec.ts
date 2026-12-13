import { validateEnv } from './env.validation';

const baseValidEnv = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/cms?pgbouncer=true',
  DIRECT_URL: 'postgresql://user:pass@localhost:5432/cms',
  JWT_ACCESS_SECRET: 'a-very-secure-access-secret-key-at-least-32-chars',
  JWT_REFRESH_SECRET: 'a-very-secure-refresh-secret-key-at-least-32-chars',
};

describe('validateEnv (mail configuration)', () => {
  it('defaults to console transport without requiring SMTP_HOST', () => {
    const config = validateEnv(baseValidEnv);
    expect(config.MAIL_TRANSPORT).toBe('console');
    expect(config.SMTP_SECURE).toBe(false);
    expect(config.SMTP_FROM).toBe('no-reply@college.edu');
  });

  it('rejects MAIL_TRANSPORT=smtp when SMTP_HOST is missing', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        MAIL_TRANSPORT: 'smtp',
      }),
    ).toThrow(/SMTP_HOST/);
  });

  it('rejects partial SMTP credentials (SMTP_USER without SMTP_PASS)', () => {
    expect(() =>
      validateEnv({
        ...baseValidEnv,
        MAIL_TRANSPORT: 'smtp',
        SMTP_HOST: 'smtp.example.com',
        SMTP_USER: 'mailer',
      }),
    ).toThrow(/SMTP_USER/);
  });

  it('parses SMTP_SECURE string values accurately without JS Boolean("false") bug', () => {
    const nonSecure = validateEnv({
      ...baseValidEnv,
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      SMTP_SECURE: 'false',
    });
    expect(nonSecure.SMTP_SECURE).toBe(false);

    const secure = validateEnv({
      ...baseValidEnv,
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
    });
    expect(secure.SMTP_SECURE).toBe(true);
  });

  it('defaults Cloudinary and certificate limits cleanly and rejects partial Cloudinary config', () => {
    const defaults = validateEnv(baseValidEnv);
    expect(defaults.CLOUDINARY_UPLOAD_FOLDER).toBe('cms/certificates');
    expect(defaults.CLOUDINARY_SIGNED_URL_TTL_SECONDS).toBe(120);
    expect(defaults.CERTIFICATE_MAX_FILE_BYTES).toBe(5 * 1024 * 1024);

    expect(() =>
      validateEnv({
        ...baseValidEnv,
        CLOUDINARY_CLOUD_NAME: 'my-cloud',
      }),
    ).toThrow(/CLOUDINARY_CLOUD_NAME/);
  });
});
