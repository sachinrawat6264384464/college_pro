import { BadRequestException, ConflictException } from '@nestjs/common';
import { SubmissionStatus } from '@cms/shared';

export type CoordinatorDecisionTarget =
  | SubmissionStatus.APPROVED
  | SubmissionStatus.REJECTED
  | SubmissionStatus.CHANGES_REQUESTED;

export type AdminOverrideDecisionTarget =
  | SubmissionStatus.APPROVED
  | SubmissionStatus.REJECTED
  | SubmissionStatus.CHANGES_REQUESTED;

export function validateStartReviewTransition(currentStatus: SubmissionStatus | string): void {
  if (currentStatus === SubmissionStatus.DRAFT) {
    throw new BadRequestException('Cannot review a DRAFT submission before the student submits it');
  }

  if (currentStatus !== SubmissionStatus.SUBMITTED) {
    throw new ConflictException(
      `Cannot start review while submission is in status "${currentStatus}"`,
    );
  }
}

export function validateCoordinatorDecisionTransition(
  currentStatus: SubmissionStatus | string,
  targetStatus: CoordinatorDecisionTarget,
  remarks?: string,
): string | null {
  if (currentStatus === SubmissionStatus.DRAFT) {
    throw new BadRequestException('Cannot review a DRAFT submission before the student submits it');
  }

  if (
    currentStatus !== SubmissionStatus.SUBMITTED &&
    currentStatus !== SubmissionStatus.UNDER_REVIEW
  ) {
    throw new ConflictException(
      `Submission in status "${currentStatus}" cannot be decided by coordinator review`,
    );
  }

  const trimmedRemarks = remarks?.trim() ?? '';
  if (
    (targetStatus === SubmissionStatus.REJECTED ||
      targetStatus === SubmissionStatus.CHANGES_REQUESTED) &&
    trimmedRemarks.length < 3
  ) {
    throw new BadRequestException(
      `Review remarks of at least 3 characters are mandatory when setting status "${targetStatus}"`,
    );
  }

  return trimmedRemarks.length > 0 ? trimmedRemarks : null;
}

export function validateAdminOverrideTransition(
  currentStatus: SubmissionStatus | string,
  targetStatus: AdminOverrideDecisionTarget,
  overrideReason: string,
  remarks?: string,
): { overrideReason: string; remarks: string | null } {
  if (currentStatus === SubmissionStatus.DRAFT) {
    throw new BadRequestException('DRAFT submissions cannot be administratively overridden');
  }

  if (currentStatus === targetStatus) {
    throw new ConflictException(`Submission is already in status "${targetStatus}"`);
  }

  const trimmedReason = overrideReason?.trim() ?? '';
  if (trimmedReason.length < 5) {
    throw new BadRequestException(
      'An explicit overrideReason of at least 5 characters is mandatory for Admin overrides',
    );
  }

  const trimmedRemarks = remarks?.trim() ?? '';
  if (
    (targetStatus === SubmissionStatus.REJECTED ||
      targetStatus === SubmissionStatus.CHANGES_REQUESTED) &&
    trimmedRemarks.length < 3
  ) {
    throw new BadRequestException(
      `Remarks of at least 3 characters are mandatory when overriding status to "${targetStatus}"`,
    );
  }

  return {
    overrideReason: trimmedReason,
    remarks: trimmedRemarks.length > 0 ? trimmedRemarks : null,
  };
}
