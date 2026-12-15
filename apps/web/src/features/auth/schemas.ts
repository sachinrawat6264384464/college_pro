import { z } from 'zod';

export const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;
export const STRONG_PASSWORD_MESSAGE =
  'Password must include uppercase, lowercase, number, and special character';

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Enter a valid institutional email or enrollment number')
    .max(255)
    .refine(
      (val) =>
        val.includes('@')
          ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)
          : /^[A-Za-z0-9._-]{3,64}$/.test(val),
      'Enter a valid institutional email or enrollment number',
    ),
  password: z.string().min(1, 'Password is required').max(128),
  institutionCode: z
    .string()
    .trim()
    .max(32, 'Institution code must be at most 32 characters')
    .optional(),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid institutional email address').max(255),
  institutionCode: z
    .string()
    .trim()
    .max(32, 'Institution code must be at most 32 characters')
    .optional(),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(20, 'Reset token must be at least 20 characters')
      .max(256, 'Reset token is too long'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128)
      .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
