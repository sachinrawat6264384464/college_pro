import { BadRequestException, ConflictException } from '@nestjs/common';
import { SubmissionStatus } from '@cms/shared';
import {
  validateAdminOverrideTransition,
  validateCoordinatorDecisionTransition,
  validateStartReviewTransition,
} from './approval-workflow.util';

describe('approval-workflow.util', () => {
  it('validates start-review transition strictly from SUBMITTED only', () => {
    expect(() => validateStartReviewTransition(SubmissionStatus.SUBMITTED)).not.toThrow();
    expect(() => validateStartReviewTransition(SubmissionStatus.DRAFT)).toThrow(
      BadRequestException,
    );
    expect(() => validateStartReviewTransition(SubmissionStatus.UNDER_REVIEW)).toThrow(
      ConflictException,
    );
    expect(() => validateStartReviewTransition(SubmissionStatus.APPROVED)).toThrow(
      ConflictException,
    );
  });

  it('validates coordinator decisions, mandatory remarks, and duplicate decision rejection', () => {
    expect(
      validateCoordinatorDecisionTransition(
        SubmissionStatus.SUBMITTED,
        SubmissionStatus.APPROVED,
        'Looks good',
      ),
    ).toBe('Looks good');

    expect(
      validateCoordinatorDecisionTransition(SubmissionStatus.UNDER_REVIEW, SubmissionStatus.APPROVED),
    ).toBeNull();

    // Missing or too-short remarks for REJECTED / CHANGES_REQUESTED
    expect(() =>
      validateCoordinatorDecisionTransition(
        SubmissionStatus.UNDER_REVIEW,
        SubmissionStatus.REJECTED,
        '  ',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateCoordinatorDecisionTransition(
        SubmissionStatus.SUBMITTED,
        SubmissionStatus.CHANGES_REQUESTED,
        'no',
      ),
    ).toThrow(BadRequestException);

    // Duplicate/already decided or DRAFT
    expect(() =>
      validateCoordinatorDecisionTransition(SubmissionStatus.DRAFT, SubmissionStatus.APPROVED),
    ).toThrow(BadRequestException);
    expect(() =>
      validateCoordinatorDecisionTransition(SubmissionStatus.APPROVED, SubmissionStatus.REJECTED, 'Late reject'),
    ).toThrow(ConflictException);
    expect(() =>
      validateCoordinatorDecisionTransition(
        SubmissionStatus.CHANGES_REQUESTED,
        SubmissionStatus.APPROVED,
      ),
    ).toThrow(ConflictException);
  });

  it('validates Admin override rules, mandatory overrideReason, and no-op prevention', () => {
    expect(() =>
      validateAdminOverrideTransition(
        SubmissionStatus.DRAFT,
        SubmissionStatus.APPROVED,
        'Emergency override',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAdminOverrideTransition(
        SubmissionStatus.APPROVED,
        SubmissionStatus.APPROVED,
        'Redundant override',
      ),
    ).toThrow(ConflictException);

    expect(() =>
      validateAdminOverrideTransition(
        SubmissionStatus.REJECTED,
        SubmissionStatus.APPROVED,
        'bad',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAdminOverrideTransition(
        SubmissionStatus.APPROVED,
        SubmissionStatus.REJECTED,
        'Verified fake organizer seal with dean',
        'ok',
      ),
    ).toThrow(BadRequestException);

    expect(
      validateAdminOverrideTransition(
        SubmissionStatus.REJECTED,
        SubmissionStatus.APPROVED,
        'Verified original certificate in dean office',
        'Overridden after verification',
      ),
    ).toEqual({
      overrideReason: 'Verified original certificate in dean office',
      remarks: 'Overridden after verification',
    });
  });
});
