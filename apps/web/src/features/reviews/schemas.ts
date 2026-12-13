import { SubmissionStatus } from '@cms/shared';
import { z } from 'zod';

export const approveSubmissionSchema = z.object({
  remarks: z.string().trim().max(2000).optional(),
});

export type ApproveSubmissionFormValues = z.infer<typeof approveSubmissionSchema>;

export const mandatoryRemarksSchema = z.object({
  remarks: z
    .string()
    .trim()
    .min(3, 'Remarks of at least 3 characters are mandatory')
    .max(2000),
});

export type MandatoryRemarksFormValues = z.infer<typeof mandatoryRemarksSchema>;

export const OVERRIDE_DECISIONS = [
  SubmissionStatus.APPROVED,
  SubmissionStatus.REJECTED,
  SubmissionStatus.CHANGES_REQUESTED,
] as const;

export const adminOverrideSchema = z
  .object({
    decision: z.enum([
      SubmissionStatus.APPROVED,
      SubmissionStatus.REJECTED,
      SubmissionStatus.CHANGES_REQUESTED,
    ]),
    overrideReason: z
      .string()
      .trim()
      .min(5, 'An explicit override reason (min 5 chars) is mandatory')
      .max(500),
    remarks: z.string().trim().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.decision === SubmissionStatus.REJECTED ||
        data.decision === SubmissionStatus.CHANGES_REQUESTED) &&
      (!data.remarks || data.remarks.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Remarks (min 3 chars) are mandatory when rejecting or requesting corrections',
      });
    }
  });

export type AdminOverrideFormValues = z.infer<typeof adminOverrideSchema>;
