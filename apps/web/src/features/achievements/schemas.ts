import { AchievementLevel } from '@cms/shared';
import { z } from 'zod';

export const ALLOWED_CERTIFICATE_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_CERTIFICATE_CLIENT_BYTES = 5 * 1024 * 1024;

export function validateCertificateClientFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasValidExt =
    lower.endsWith('.pdf') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png');
  if (!hasValidExt) {
    return 'Only PDF, JPG, and PNG certificate files are allowed.';
  }
  if (
    file.type &&
    !ALLOWED_CERTIFICATE_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_CERTIFICATE_MIME_TYPES)[number],
    )
  ) {
    return 'Unsupported file type. Upload a PDF, JPG, or PNG certificate.';
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_CERTIFICATE_CLIENT_BYTES) {
    return 'Certificate exceeds the 5 MB file size limit.';
  }
  return null;
}

export const createCategorySchema = z.object({
  code: z.string().trim().min(2, 'Code must be 2–48 chars').max(48),
  name: z.string().trim().min(2, 'Category name required').max(120),
  description: z.string().trim().max(500).optional(),
  requiresCertificate: z.boolean(),
  maxPoints: z.union([z.coerce.number().int().min(0).max(1000), z.literal('')]).optional(),
});

export type CreateCategoryFormValues = z.infer<typeof createCategorySchema>;

export const createCatalogSchema = z.object({
  categoryId: z.string().uuid('Select a category'),
  title: z.string().trim().min(2, 'Event title required').max(200),
  organizerName: z.string().trim().min(2, 'Organizer required').max(200),
  level: z.nativeEnum(AchievementLevel),
  eventDate: z.string().min(1, 'Event date required'),
  description: z.string().trim().max(2000).optional(),
});

export type CreateCatalogFormValues = z.infer<typeof createCatalogSchema>;

export const submissionFormSchema = z.object({
  categoryId: z.string().uuid('Select an achievement category'),
  achievementId: z.string().optional(),
  eventName: z.string().trim().min(2, 'Event name must be at least 2 characters').max(200),
  organizerName: z.string().trim().min(2, 'Organizer name is required').max(200),
  level: z.nativeEnum(AchievementLevel),
  achievementDate: z.string().min(1, 'Achievement date is required'),
  positionOrAward: z.string().trim().max(120).optional(),
  description: z.string().trim().max(4000).optional(),
  submitNow: z.boolean().optional(),
});

export type SubmissionFormValues = z.infer<typeof submissionFormSchema>;
