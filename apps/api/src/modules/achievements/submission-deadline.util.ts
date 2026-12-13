import { BadRequestException } from '@nestjs/common';
import { SemesterStatus } from '@cms/shared';

export interface SemesterWindowInput {
  status: SemesterStatus | string;
  closedAt: Date | null;
  submissionDeadline: Date | null;
  allowLateSubmissions: boolean;
  lateSubmissionUntil: Date | null;
}

export interface SubmissionWindowEvaluation {
  isLate: boolean;
}

/**
 * Enforces ADR-010:
 * - Closed / archived / upcoming semesters block submissions.
 * - On-time submissions (before or at submissionDeadline, or when no deadline is set) have isLate = false.
 * - Past-deadline submissions are allowed with isLate = true ONLY when allowLateSubmissions is true
 *   and the current time is within lateSubmissionUntil (if configured).
 */
export function evaluateSemesterSubmissionWindow(
  semester: SemesterWindowInput,
  now: Date = new Date(),
): SubmissionWindowEvaluation {
  if (
    semester.status === SemesterStatus.CLOSED ||
    semester.status === SemesterStatus.ARCHIVED ||
    semester.closedAt !== null
  ) {
    throw new BadRequestException(
      'Submissions are not allowed because the target semester is closed or archived',
    );
  }

  if (semester.status === SemesterStatus.UPCOMING) {
    throw new BadRequestException(
      'Submissions are not open yet because the target semester is upcoming',
    );
  }

  if (!semester.submissionDeadline || now <= semester.submissionDeadline) {
    return { isLate: false };
  }

  if (!semester.allowLateSubmissions) {
    throw new BadRequestException('The submission deadline for this semester has passed');
  }

  if (semester.lateSubmissionUntil && now > semester.lateSubmissionUntil) {
    throw new BadRequestException(
      'The late submission grace period for this semester has expired',
    );
  }

  return { isLate: true };
}
