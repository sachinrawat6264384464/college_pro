import {
  EnrollmentStatus,
  NotificationChannel,
  NotificationPriority,
  NotificationType,
  SemesterStatus,
  StudentStatus,
} from '@cms/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationOutboxService } from './notification-outbox.service';

describe('NotificationDispatcherService', () => {
  let tx: {
    notification: { createMany: jest.Mock; create: jest.Mock };
    user: { findMany: jest.Mock };
    notificationRecipient: { createMany: jest.Mock };
    notificationLog: { create: jest.Mock; createMany: jest.Mock };
    studentEnrollment: { findFirst: jest.Mock };
    coordinatorAssignment: { findMany: jest.Mock };
  };
  let prisma: Record<string, unknown>;
  let outbox: { flushNotification: jest.Mock };
  let dispatcher: NotificationDispatcherService;

  beforeEach(() => {
    tx = {
      notification: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn(),
      },
      user: { findMany: jest.fn() },
      notificationRecipient: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      notificationLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-inapp' }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      studentEnrollment: { findFirst: jest.fn() },
      coordinatorAssignment: { findMany: jest.fn() },
    };
    prisma = {
      institution: { findMany: jest.fn() },
      semester: { findMany: jest.fn() },
      studentEnrollment: { findMany: jest.fn() },
      $transaction: jest.fn((cb: (t: unknown) => Promise<unknown>) => cb(tx)),
    };
    outbox = { flushNotification: jest.fn().mockResolvedValue({ processed: 0, sent: 0, failed: 0 }) };
    dispatcher = new NotificationDispatcherService(
      prisma as unknown as PrismaService,
      outbox as unknown as NotificationOutboxService,
    );
  });

  it('deduplicates repeated events by idempotencyKey without creating duplicate recipients or emails', async () => {
    tx.notification.createMany.mockResolvedValue({ count: 0 });

    const res = await dispatcher.dispatchInTransaction(tx as never, {
      institutionId: 'inst-1',
      type: NotificationType.ACHIEVEMENT_SUBMITTED,
      title: 'New Submission',
      message: 'Submitted',
      idempotencyKey: 'ACHIEVEMENT_SUBMITTED:sub-1:v1',
      recipientUserIds: ['coord-1'],
    });

    expect(res).toEqual({
      notificationId: null,
      recipientCount: 0,
      emailQueuedCount: 0,
      deduplicated: true,
    });
    expect(tx.user.findMany).not.toHaveBeenCalled();
    expect(tx.notificationRecipient.createMany).not.toHaveBeenCalled();
    expect(tx.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it('enforces mandatory in-app delivery while respecting emailEnabled=false preferences', async () => {
    tx.user.findMany.mockResolvedValue([
      {
        id: 'stu-1',
        email: 'stu1@college.edu',
        fullName: 'Student One',
        notificationPreference: {
          inAppEnabled: false,
          emailEnabled: false,
          announcementEmailEnabled: false,
          deadlineRemindersEnabled: false,
        },
      },
    ]);

    const res = await dispatcher.dispatchInTransaction(tx as never, {
      institutionId: 'inst-1',
      type: NotificationType.ACHIEVEMENT_APPROVED,
      priority: NotificationPriority.HIGH,
      title: 'Approved',
      message: 'Your achievement was approved',
      idempotencyKey: 'ACHIEVEMENT_APPROVED:sub-1:v1:rev-1',
      recipientUserIds: ['stu-1'],
    });

    expect(res.deduplicated).toBe(false);
    expect(res.recipientCount).toBe(1); // Mandatory in-app cannot be suppressed
    expect(res.emailQueuedCount).toBe(0); // emailEnabled=false honored
    expect(tx.notificationRecipient.createMany).toHaveBeenCalledTimes(1);
    expect(tx.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it('queues email outbox for critical workflow notifications when emailEnabled=true', async () => {
    tx.user.findMany.mockResolvedValue([
      {
        id: 'coord-1',
        email: 'coord1@college.edu',
        fullName: 'Coordinator One',
        notificationPreference: null,
      },
    ]);
    tx.studentEnrollment.findFirst.mockResolvedValue({
      branchId: 'branch-1',
      academicYearId: 'year-1',
      sectionId: 'sec-1',
      branch: { program: { departmentId: 'dept-cs' } },
    });
    tx.coordinatorAssignment.findMany.mockResolvedValue([
      { coordinatorUserId: 'coord-1' },
      { coordinatorUserId: 'stu-1' }, // same user excluded cleanly
    ]);

    const res = await dispatcher.notifyCoordinatorsForSubmissionTx(tx as never, {
      institutionId: 'inst-1',
      submissionId: 'sub-1',
      enrollmentId: 'enr-1',
      studentUserId: 'stu-1',
      studentName: 'Student One',
      eventName: 'Hackathon',
      submissionVersion: 1,
      isResubmission: false,
      isLate: false,
    });

    expect(res.recipientCount).toBe(1);
    expect(res.emailQueuedCount).toBe(1);
    expect(tx.notificationLog.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            channel: NotificationChannel.EMAIL,
            recipientEmail: 'coord1@college.edu',
          }),
        ],
      }),
    );
  });

  it('dispatches deadline reminders across active institutions excluding closed semesters and inactive students', async () => {
    const fixedNow = new Date('2026-12-13T10:00:00.000Z');
    (prisma.institution as { findMany: jest.Mock }).findMany.mockResolvedValue([{ id: 'inst-1' }]);
    (prisma.semester as { findMany: jest.Mock }).findMany.mockResolvedValue([
      {
        id: 'sem-due',
        name: 'Semester 1',
        number: 1,
        submissionDeadline: new Date('2026-12-14T10:00:00.000Z'),
      },
    ]);
    (prisma.studentEnrollment as { findMany: jest.Mock }).findMany.mockResolvedValue([
      { student: { userId: 'stu-active-1' } },
    ]);
    tx.user.findMany.mockResolvedValue([
      {
        id: 'stu-active-1',
        email: 'stu1@college.edu',
        fullName: 'Student One',
        notificationPreference: null,
      },
    ]);

    const summary = await dispatcher.dispatchDeadlineRemindersForAllInstitutions(48, fixedNow);
    expect(summary).toEqual({
      institutionsChecked: 1,
      semestersProcessed: 1,
      notificationsCreated: 1,
      recipientsNotified: 1,
    });
    expect((prisma.semester as { findMany: jest.Mock }).findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          closedAt: null,
          status: SemesterStatus.ACTIVE,
        }),
      }),
    );
    expect((prisma.studentEnrollment as { findMany: jest.Mock }).findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: EnrollmentStatus.ACTIVE,
          student: expect.objectContaining({
            status: StudentStatus.ACTIVE,
          }),
        }),
      }),
    );
  });
});
