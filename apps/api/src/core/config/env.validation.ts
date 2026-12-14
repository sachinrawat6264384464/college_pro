import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    APP_WEB_URL: z.string().url().default('http://localhost:3000'),
    SWAGGER_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
      .transform((val) => {
        if (val === '' || val === undefined) return undefined;
        return val === true || val === 'true' || val === '1';
      })
      .optional(),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    DIRECT_URL: z.string().min(1, 'DIRECT_URL is required'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_UPLOAD_FOLDER: z.string().default('cms/certificates'),
    CLOUDINARY_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(10).max(3600).default(120),
    CERTIFICATE_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(20 * 1024 * 1024)
      .default(5 * 1024 * 1024),
    MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z
      .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
      .transform((val) => val === true || val === 'true' || val === '1')
      .default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().default('no-reply@college.edu'),
    NOTIFICATION_SCHEDULERS_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
      .transform((val) => {
        if (val === '' || val === undefined) return undefined;
        return val === true || val === 'true' || val === '1';
      })
      .optional(),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(30000),
    ANNOUNCEMENT_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(60000),
    DEADLINE_REMINDER_POLL_INTERVAL_MS: z.coerce.number().int().min(5000).default(3600000),
    DEADLINE_REMINDER_WINDOW_HOURS: z.coerce.number().int().min(1).max(336).default(72),
  })
  .superRefine((data, ctx) => {
    if (data.MAIL_TRANSPORT === 'smtp' && (!data.SMTP_HOST || data.SMTP_HOST.trim() === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when MAIL_TRANSPORT is set to smtp',
      });
    }
    if ((data.SMTP_USER && !data.SMTP_PASS) || (!data.SMTP_USER && data.SMTP_PASS)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_USER'],
        message: 'SMTP_USER and SMTP_PASS must both be provided together when using SMTP auth',
      });
    }
    const cloudValues = [
      data.CLOUDINARY_CLOUD_NAME?.trim(),
      data.CLOUDINARY_API_KEY?.trim(),
      data.CLOUDINARY_API_SECRET?.trim(),
    ];
    const hasAnyCloud = cloudValues.some((v) => Boolean(v));
    const hasAllCloud = cloudValues.every((v) => Boolean(v));
    if (hasAnyCloud && !hasAllCloud) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLOUDINARY_CLOUD_NAME'],
        message:
          'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must all be set together',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
