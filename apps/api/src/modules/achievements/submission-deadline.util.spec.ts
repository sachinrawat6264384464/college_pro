import { BadRequestException } from '@nestjs/common';
import { SemesterStatus } from '@cms/shared';
import { evaluateSemesterSubmissionWindow } from './submission-deadline.util';

describe('evaluateSemesterSubmissionWindow', () => {
  const deadline = new Date('2026-12-10T23:59:59.000Z');
  const graceEnd = new Date('2026-12-15T23:59:59.000Z');

  it('allows on-time submissions with isLate = false', () => {
    const res = evaluateSemesterSubmissionWindow(
      {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: deadline,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      },
      new Date('2026-12-10T10:00:00.000Z'),
    );
    expect(res).toEqual({ isLate: false });
  });

  it('allows submissions when no deadline is configured', () => {
    const res = evaluateSemesterSubmissionWindow(
      {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: null,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      },
      new Date('2026-12-20T10:00:00.000Z'),
    );
    expect(res).toEqual({ isLate: false });
  });

  it('allows past-deadline submissions flagged isLate = true within grace period', () => {
    const res = evaluateSemesterSubmissionWindow(
      {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: deadline,
        allowLateSubmissions: true,
        lateSubmissionUntil: graceEnd,
      },
      new Date('2026-12-12T10:00:00.000Z'),
    );
    expect(res).toEqual({ isLate: true });
  });

  it('blocks past-deadline submissions when allowLateSubmissions is false or grace expired', () => {
    expect(() =>
      evaluateSemesterSubmissionWindow(
        {
          status: SemesterStatus.ACTIVE,
          closedAt: null,
          submissionDeadline: deadline,
          allowLateSubmissions: false,
          lateSubmissionUntil: null,
        },
        new Date('2026-12-11T00:00:01.000Z'),
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      evaluateSemesterSubmissionWindow(
        {
          status: SemesterStatus.ACTIVE,
          closedAt: null,
          submissionDeadline: deadline,
          allowLateSubmissions: true,
          lateSubmissionUntil: graceEnd,
        },
        new Date('2026-12-16T00:00:00.000Z'),
      ),
    ).toThrow(BadRequestException);
  });

  it('blocks CLOSED, ARCHIVED, UPCOMING, or closedAt != null semesters', () => {
    expect(() =>
      evaluateSemesterSubmissionWindow({
        status: SemesterStatus.CLOSED,
        closedAt: new Date('2026-12-01T00:00:00.000Z'),
        submissionDeadline: null,
        allowLateSubmissions: true,
        lateSubmissionUntil: null,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      evaluateSemesterSubmissionWindow({
        status: SemesterStatus.UPCOMING,
        closedAt: null,
        submissionDeadline: null,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      }),
    ).toThrow(BadRequestException);
  });
});
