import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  AnnouncementStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPriority,
  NotificationType,
  RoleCode,
  SemesterStatus,
} from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { MailService } from '../src/modules/mail/mail.service';

describe('Notifications & Announcements (e2e)', () => {
  let app!: INestApplication;
  let jwtService!: JwtService;
  let mailService!: MailService;

  const instId = '11111111-1111-4111-8111-111111111111';
  const deptCsId = '22222222-2222-4222-8222-222222222222';
  const deptMechId = '33333333-3333-4333-8333-333333333333';
  const branchCsId = '44444444-4444-4444-8444-444444444444';
  const branchMechId = '55555555-5555-4555-8555-555555555555';
  const year2026Id = '66666666-6666-4666-8666-666666666666';
  const secCsAId = '77777777-7777-4777-8777-777777777777';
  const secCsBId = '88888888-8888-4888-8888-888888888888';
  const secMechAId = '99999999-9999-4999-8999-999999999999';
  const semActiveId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const catNoCertId = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';

  const adminUserId = '10101010-1010-4010-8010-101010101010';
  const hodCsUserId = '20202020-2020-4020-8020-202020202020';
  const coordCsAUserId = '30303030-3030-4030-8030-303030303030';
  const coordMechUserId = '31313131-3131-4131-8131-313131313131';
  const facultyCsUserId = '40404040-4040-4040-8040-404040404040';
  const facultyMechUserId = '41414141-4141-4141-8141-414141414141';
  const stuAUserId = '50505050-5050-4050-8050-505050505050';
  const stuBUserId = '60606060-6060-4060-8060-606060606060';

  const stuAProfId = '51515151-5151-4151-8151-515151515151';
  const stuBProfId = '61616161-6161-4161-8161-616161616161';
  const enrAId = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1';
  const enrBId = 'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4';

  const usersList = [
    { id: adminUserId, institutionId: instId, email: 'admin@college.edu', fullName: 'College Admin', isActive: true, deletedAt: null, roles: [RoleCode.COLLEGE_ADMIN] },
    { id: hodCsUserId, institutionId: instId, email: 'hod.cs@college.edu', fullName: 'HOD CS', isActive: true, deletedAt: null, roles: [RoleCode.HOD] },
    { id: coordCsAUserId, institutionId: instId, email: 'coord.csa@college.edu', fullName: 'Coord A', isActive: true, deletedAt: null, roles: [RoleCode.DEPARTMENT_COORDINATOR] },
    { id: coordMechUserId, institutionId: instId, email: 'coord.mech@college.edu', fullName: 'Coord Mech', isActive: true, deletedAt: null, roles: [RoleCode.DEPARTMENT_COORDINATOR] },
    { id: facultyCsUserId, institutionId: instId, email: 'fac.cs@college.edu', fullName: 'Faculty CS', isActive: true, deletedAt: null, roles: [RoleCode.FACULTY] },
    { id: facultyMechUserId, institutionId: instId, email: 'fac.mech@college.edu', fullName: 'Faculty Mech', isActive: true, deletedAt: null, roles: [RoleCode.FACULTY] },
    { id: stuAUserId, institutionId: instId, email: 'stua@college.edu', fullName: 'Student A', isActive: true, deletedAt: null, roles: [RoleCode.STUDENT] },
    { id: stuBUserId, institutionId: instId, email: 'stub@college.edu', fullName: 'Student B', isActive: true, deletedAt: null, roles: [RoleCode.STUDENT] },
  ];
  const usersMap = new Map(usersList.map((u) => [u.id, u]));

  const branches = [
    { id: branchCsId, institutionId: instId, code: 'CSE', name: 'CSE', program: { id: 'prog-cs', code: 'BTECH', name: 'B.Tech', departmentId: deptCsId, department: { id: deptCsId, code: 'CSE', name: 'CS' } } },
    { id: branchMechId, institutionId: instId, code: 'MECH', name: 'MECH', program: { id: 'prog-mech', code: 'BTECH_M', name: 'B.Tech M', departmentId: deptMechId, department: { id: deptMechId, code: 'MECH', name: 'Mech' } } },
  ];

  const sections = [
    { id: secCsAId, institutionId: instId, branchId: branchCsId, academicYearId: year2026Id, name: 'A', deletedAt: null, branch: branches[0] },
    { id: secCsBId, institutionId: instId, branchId: branchCsId, academicYearId: year2026Id, name: 'B', deletedAt: null, branch: branches[0] },
    { id: secMechAId, institutionId: instId, branchId: branchMechId, academicYearId: year2026Id, name: 'A', deletedAt: null, branch: branches[1] },
  ];

  const semesters = [
    { id: semActiveId, institutionId: instId, number: 1, name: 'Sem 1 Active', status: SemesterStatus.ACTIVE, closedAt: null, submissionDeadline: new Date(Date.now() + 86_400_000), allowLateSubmissions: false, lateSubmissionUntil: null },
  ];

  const enrollments = [
    { id: enrAId, studentId: stuAProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[0], semester: semesters[0] },
    { id: enrBId, studentId: stuBProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsBId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[1], semester: semesters[0] },
  ];

  const studentProfiles = [
    { id: stuAProfId, institutionId: instId, userId: stuAUserId, enrollmentNumber: '2026CSE001', deletedAt: null, user: usersMap.get(stuAUserId), enrollments: [enrollments[0]] },
    { id: stuBProfId, institutionId: instId, userId: stuBUserId, enrollmentNumber: '2026CSE002', deletedAt: null, user: usersMap.get(stuBUserId), enrollments: [enrollments[1]] },
  ];

  const categories = [
    { id: catNoCertId, institutionId: instId, code: 'WORKSHOP', name: 'Workshops', description: null, requiresCertificate: false, maxPoints: 10, isActive: true, deletedAt: null },
  ];

  const departments = [
    { id: deptCsId, institutionId: instId, code: 'CSE', name: 'Computer Science', deletedAt: null },
    { id: deptMechId, institutionId: instId, code: 'MECH', name: 'Mechanical', deletedAt: null },
  ];

  interface NotifRow {
    id: string;
    institutionId: string;
    type: string;
    priority: NotificationPriority;
    title: string;
    message: string;
    entityType: string | null;
    entityId: string | null;
    idempotencyKey: string | null;
    expiresAt: Date | null;
    createdAt: Date;
  }

  interface RecipientRow {
    id: string;
    notificationId: string;
    userId: string;
    isRead: boolean;
    readAt: Date | null;
    archivedAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
  }

  interface NotifLogRow {
    id: string;
    notificationId: string;
    userId: string | null;
    channel: NotificationChannel;
    recipientEmail: string | null;
    status: NotificationDeliveryStatus;
    payloadJson: unknown;
    attemptCount: number;
    nextRetryAt: Date | null;
    idempotencyKey: string | null;
    errorMessage: string | null;
    sentAt: Date | null;
    createdAt: Date;
  }

  interface PrefRow {
    id: string;
    institutionId: string;
    userId: string;
    inAppEnabled: boolean;
    emailEnabled: boolean;
    announcementEmailEnabled: boolean;
    deadlineRemindersEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
  }

  interface AnnouncementRow {
    id: string;
    institutionId: string;
    departmentId: string | null;
    createdBy: string;
    title: string;
    content: string;
    category: string;
    priority: NotificationPriority;
    status: AnnouncementStatus;
    targetRoles: RoleCode[];
    startsAt: Date | null;
    publishedAt: Date | null;
    expiresAt: Date | null;
    archivedAt: Date | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
  }

  interface AnnouncementReadRow {
    id: string;
    announcementId: string;
    userId: string;
    readAt: Date;
  }

  let submissions: Array<Record<string, unknown>> = [];
  let reviews: Array<Record<string, unknown>> = [];
  let statusHistory: Array<Record<string, unknown>> = [];
  let notifications: NotifRow[] = [];
  let recipients: RecipientRow[] = [];
  let notifLogs: NotifLogRow[] = [];
  let prefs: PrefRow[] = [];
  let announcements: AnnouncementRow[] = [];
  let announcementReads: AnnouncementReadRow[] = [];

  function userDeptMembership(userId: string): string[] {
    if (userId === hodCsUserId || userId === facultyCsUserId || userId === coordCsAUserId || userId === stuAUserId || userId === stuBUserId) {
      return [deptCsId];
    }
    if (userId === facultyMechUserId || userId === coordMechUserId) {
      return [deptMechId];
    }
    return [];
  }

  function matchAnnouncementClause(row: AnnouncementRow, clause: Record<string, unknown>, actorUserId?: string): boolean {
    if (clause.institutionId && row.institutionId !== clause.institutionId) return false;
    if (clause.deletedAt === null && row.deletedAt !== null) return false;
    if (clause.isActive !== undefined && row.isActive !== clause.isActive) return false;
    if (clause.status && row.status !== clause.status) return false;
    if (clause.category && row.category !== clause.category) return false;
    if (clause.priority && row.priority !== clause.priority) return false;
    if (clause.departmentId !== undefined) {
      if (clause.departmentId === null && row.departmentId !== null) return false;
      if (typeof clause.departmentId === 'string' && row.departmentId !== clause.departmentId) return false;
      if (typeof clause.departmentId === 'object' && clause.departmentId !== null && 'in' in clause.departmentId) {
        if (!row.departmentId || !(clause.departmentId as { in: string[] }).in.includes(row.departmentId)) return false;
      }
    }
    if (clause.publishedAt && typeof clause.publishedAt === 'object' && 'lte' in clause.publishedAt) {
      if (!row.publishedAt || row.publishedAt > (clause.publishedAt as { lte: Date }).lte) return false;
    }
    if (clause.startsAt && typeof clause.startsAt === 'object' && 'lte' in clause.startsAt) {
      if (!row.startsAt || row.startsAt > (clause.startsAt as { lte: Date }).lte) return false;
    }
    if (clause.expiresAt && typeof clause.expiresAt === 'object' && 'gt' in clause.expiresAt) {
      if (!row.expiresAt || row.expiresAt <= (clause.expiresAt as { gt: Date }).gt) return false;
    }
    if (clause.targetRoles && typeof clause.targetRoles === 'object') {
      const tr = clause.targetRoles as { isEmpty?: boolean; hasSome?: RoleCode[] };
      if (tr.isEmpty === true && row.targetRoles.length > 0) return false;
      if (tr.hasSome && !row.targetRoles.some((r) => tr.hasSome!.includes(r))) return false;
    }
    if (clause.reads && typeof clause.reads === 'object' && actorUserId) {
      const hasRead = announcementReads.some((r) => r.announcementId === row.id && r.userId === actorUserId);
      if ('none' in clause.reads && hasRead) return false;
      if ('some' in clause.reads && !hasRead) return false;
    }
    if (Array.isArray(clause.OR)) {
      return clause.OR.some((c) => matchAnnouncementClause(row, c as Record<string, unknown>, actorUserId));
    }
    if (Array.isArray(clause.AND)) {
      return clause.AND.every((c) => matchAnnouncementClause(row, c as Record<string, unknown>, actorUserId));
    }
    return true;
  }

  const mockPrisma: {
    $connect: jest.Mock;
    $disconnect: jest.Mock;
    $transaction: jest.Mock;
    [key: string]: unknown;
  } = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(async <T>(cb: (tx: typeof mockPrisma) => Promise<T>): Promise<T> => cb(mockPrisma)),
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const user = usersMap.get(where.id.replace('sid-', ''));
        if (!user) return null;
        return {
          id: where.id,
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          user: {
            ...user,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: user.roles.map((r) => ({ role: { code: r } })),
          },
        };
      }),
    },
    user: {
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return usersList
          .filter((u) => {
            if (where.institutionId && u.institutionId !== where.institutionId) return false;
            if (where.id && typeof where.id === 'object' && 'in' in where.id) {
              if (!(where.id as { in: string[] }).in.includes(u.id)) return false;
            }
            if (where.id && typeof where.id === 'object' && 'not' in where.id) {
              if (u.id === (where.id as { not: string }).not) return false;
            }
            if (where.userRoles && typeof where.userRoles === 'object') {
              const codes = ((where.userRoles as { some?: { role?: { code?: { in?: RoleCode[] } } } }).some?.role?.code?.in) ?? [];
              if (codes.length > 0 && !u.roles.some((r) => codes.includes(r))) return false;
            }
            if (Array.isArray(where.OR)) {
              const depts = userDeptMembership(u.id);
              const matchedDept = depts.some((d) =>
                JSON.stringify(where.OR).includes(d),
              );
              if (!matchedDept) return false;
            }
            return true;
          })
          .map((u) => ({
            ...u,
            notificationPreference: prefs.find((p) => p.userId === u.id) ?? null,
          }));
      }),
    },
    department: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        departments.find((d) => d.id === where.id) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where: { hodUserId?: string } }) =>
        where.hodUserId === hodCsUserId ? [{ id: deptCsId }] : [],
      ),
    },
    coordinatorAssignment: {
      findMany: jest.fn(async ({ where }: { where: { coordinatorUserId?: string; departmentId?: string } }) => {
        if (where.coordinatorUserId === coordCsAUserId) {
          return [{ id: 'assign-1', departmentId: deptCsId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, coordinatorUserId: coordCsAUserId }];
        }
        if (where.coordinatorUserId === coordMechUserId) {
          return [{ id: 'assign-2', departmentId: deptMechId, branchId: branchMechId, academicYearId: year2026Id, sectionId: secMechAId, coordinatorUserId: coordMechUserId }];
        }
        if (where.departmentId === deptCsId) {
          return [{ id: 'assign-1', departmentId: deptCsId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, coordinatorUserId: coordCsAUserId }];
        }
        if (where.departmentId === deptMechId) {
          return [{ id: 'assign-2', departmentId: deptMechId, branchId: branchMechId, academicYearId: year2026Id, sectionId: secMechAId, coordinatorUserId: coordMechUserId }];
        }
        return [];
      }),
    },
    facultyProfile: {
      findMany: jest.fn(async ({ where }: { where: { userId?: string } }) => {
        if (where.userId === facultyCsUserId) return [{ departmentId: deptCsId }];
        if (where.userId === facultyMechUserId) return [{ departmentId: deptMechId }];
        return [];
      }),
    },
    studentProfile: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; userId?: string } }) =>
        studentProfiles.find((s) => (where.id ? s.id === where.id : s.userId === where.userId)) ?? null,
      ),
    },
    studentEnrollment: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; studentId?: string } }) =>
        enrollments.find((e) => (where.id ? e.id === where.id : e.studentId === where.studentId)) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where: { studentId?: string } }) =>
        enrollments.filter((e) => e.studentId === where.studentId),
      ),
    },
    achievementCategory: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        categories.find((c) => c.id === where.id) ?? null,
      ),
    },
    achievementSubmission: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          ...data,
          submissionVersion: 1,
          createdAt: new Date(),
          deletedAt: null,
        };
        submissions.push(row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) => {
        const sub = submissions.find((s) => s.id === where.id && s.deletedAt === null);
        if (!sub) return null;
        const student = studentProfiles.find((s) => s.id === sub.studentId);
        const enrollment = enrollments.find((e) => e.id === sub.enrollmentId);
        return {
          ...sub,
          student,
          enrollment,
          category: categories[0],
          semester: semesters[0],
          certificates: [],
          reviews: reviews.filter((r) => r.submissionId === sub.id),
          statusHistory: statusHistory.filter((h) => h.submissionId === sub.id),
          _count: { certificates: 0, reviews: 0 },
        };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = submissions.find((s) => s.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: { id: string; status?: string }; data: Record<string, unknown> }) => {
        const matched = submissions.filter((s) => s.id === where.id && (!where.status || s.status === where.status));
        for (const r of matched) Object.assign(r, data);
        return { count: matched.length };
      }),
    },
    achievementReview: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: randomUUID(), ...data };
        reviews.push(row);
        return row;
      }),
    },
    achievementStatusHistory: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date() };
        statusHistory.push(row);
        return row;
      }),
    },
    certificate: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notification: {
      create: jest.fn(async ({ data }: { data: Partial<NotifRow> }) => {
        const row: NotifRow = {
          id: data.id ?? randomUUID(),
          institutionId: data.institutionId!,
          type: data.type!,
          priority: data.priority ?? NotificationPriority.NORMAL,
          title: data.title!,
          message: data.message!,
          entityType: data.entityType ?? null,
          entityId: data.entityId ?? null,
          idempotencyKey: data.idempotencyKey ?? null,
          expiresAt: data.expiresAt ?? null,
          createdAt: new Date(),
        };
        notifications.push(row);
        return row;
      }),
      createMany: jest.fn(async ({ data, skipDuplicates }: { data: Array<Partial<NotifRow>>; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          if (skipDuplicates && item.idempotencyKey && notifications.some((n) => n.institutionId === item.institutionId && n.idempotencyKey === item.idempotencyKey)) {
            continue;
          }
          notifications.push({
            id: item.id ?? randomUUID(),
            institutionId: item.institutionId!,
            type: item.type!,
            priority: item.priority ?? NotificationPriority.NORMAL,
            title: item.title!,
            message: item.message!,
            entityType: item.entityType ?? null,
            entityId: item.entityId ?? null,
            idempotencyKey: item.idempotencyKey ?? null,
            expiresAt: item.expiresAt ?? null,
            createdAt: new Date(),
          });
          count += 1;
        }
        return { count };
      }),
    },
    notificationRecipient: {
      createMany: jest.fn(async ({ data, skipDuplicates }: { data: Array<Partial<RecipientRow>>; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          if (skipDuplicates && recipients.some((r) => r.notificationId === item.notificationId && r.userId === item.userId)) {
            continue;
          }
          recipients.push({
            id: randomUUID(),
            notificationId: item.notificationId!,
            userId: item.userId!,
            isRead: false,
            readAt: null,
            archivedAt: null,
            deletedAt: null,
            createdAt: new Date(),
          });
          count += 1;
        }
        return { count };
      }),
      findMany: jest.fn(async ({ where, skip = 0, take = 20 }: { where: Record<string, unknown>; skip?: number; take?: number }) => {
        const filtered = recipients
          .filter((r) => {
            if (where.userId && r.userId !== where.userId) return false;
            if (where.deletedAt === null && r.deletedAt !== null) return false;
            if (where.archivedAt === null && r.archivedAt !== null) return false;
            if (where.isRead !== undefined && r.isRead !== where.isRead) return false;
            const n = notifications.find((x) => x.id === r.notificationId);
            if (!n) return false;
            const notifWhere = where.notification as Record<string, unknown> | undefined;
            if (notifWhere?.type && n.type !== notifWhere.type) return false;
            return true;
          })
          .map((r) => ({ ...r, notification: notifications.find((x) => x.id === r.notificationId)! }));
        return filtered.slice(skip, skip + take);
      }),
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return recipients.filter((r) => {
          if (where.userId && r.userId !== where.userId) return false;
          if (where.deletedAt === null && r.deletedAt !== null) return false;
          if (where.archivedAt === null && r.archivedAt !== null) return false;
          if (where.isRead !== undefined && r.isRead !== where.isRead) return false;
          const n = notifications.find((x) => x.id === r.notificationId);
          if (!n) return false;
          const notifWhere = where.notification as Record<string, unknown> | undefined;
          if (notifWhere?.type && n.type !== notifWhere.type) return false;
          return true;
        }).length;
      }),
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const found = recipients.find((r) => {
          if (where.deletedAt === null && r.deletedAt !== null) return false;
          if (where.id && r.id !== where.id) return false;
          if (Array.isArray(where.OR)) {
            return where.OR.some((opt: Record<string, unknown>) =>
              (opt.id ? r.id === opt.id : r.notificationId === opt.notificationId) && r.userId === opt.userId,
            );
          }
          return true;
        });
        return found ?? null;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = recipients.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { ...row, notification: notifications.find((x) => x.id === row.notificationId) };
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const r of recipients) {
          if (where.userId && r.userId !== where.userId) continue;
          if (where.deletedAt === null && r.deletedAt !== null) continue;
          if (where.isRead !== undefined && r.isRead !== where.isRead) continue;
          Object.assign(r, data);
          count += 1;
        }
        return { count };
      }),
    },
    notificationLog: {
      create: jest.fn(async ({ data }: { data: Partial<NotifLogRow> }) => {
        const row: NotifLogRow = {
          id: randomUUID(),
          notificationId: data.notificationId!,
          userId: data.userId ?? null,
          channel: data.channel!,
          recipientEmail: data.recipientEmail ?? null,
          status: data.status ?? NotificationDeliveryStatus.PENDING,
          payloadJson: data.payloadJson ?? null,
          attemptCount: data.attemptCount ?? 0,
          nextRetryAt: data.nextRetryAt ?? null,
          idempotencyKey: data.idempotencyKey ?? null,
          errorMessage: null,
          sentAt: data.sentAt ?? null,
          createdAt: new Date(),
        };
        notifLogs.push(row);
        return row;
      }),
      createMany: jest.fn(async ({ data }: { data: Array<Partial<NotifLogRow>> }) => {
        for (const item of data) {
          notifLogs.push({
            id: randomUUID(),
            notificationId: item.notificationId!,
            userId: item.userId ?? null,
            channel: item.channel!,
            recipientEmail: item.recipientEmail ?? null,
            status: item.status ?? NotificationDeliveryStatus.PENDING,
            payloadJson: item.payloadJson ?? null,
            attemptCount: item.attemptCount ?? 0,
            nextRetryAt: item.nextRetryAt ?? null,
            idempotencyKey: item.idempotencyKey ?? null,
            errorMessage: null,
            sentAt: item.sentAt ?? null,
            createdAt: new Date(),
          });
        }
        return { count: data.length };
      }),
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        notifLogs.filter((l) => {
          if (where.channel && l.channel !== where.channel) return false;
          if (where.notificationId && l.notificationId !== where.notificationId) return false;
          if (where.status && typeof where.status === 'object' && 'in' in where.status) {
            if (!(where.status as { in: NotificationDeliveryStatus[] }).in.includes(l.status)) return false;
          }
          return true;
        }),
      ),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const matched = notifLogs.filter((l) => l.id === where.id && l.status === where.status && l.attemptCount === where.attemptCount);
        for (const l of matched) Object.assign(l, data);
        return { count: matched.length };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const l = notifLogs.find((x) => x.id === where.id)!;
        Object.assign(l, data);
        return l;
      }),
    },
    userNotificationPreference: {
      findUnique: jest.fn(async ({ where }: { where: { userId: string } }) =>
        prefs.find((p) => p.userId === where.userId) ?? null,
      ),
      upsert: jest.fn(async ({ where, create, update }: { where: { userId: string }; create: Partial<PrefRow>; update: Partial<PrefRow> }) => {
        const existing = prefs.find((p) => p.userId === where.userId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row: PrefRow = {
          id: randomUUID(),
          institutionId: create.institutionId!,
          userId: create.userId!,
          inAppEnabled: create.inAppEnabled ?? true,
          emailEnabled: create.emailEnabled ?? true,
          announcementEmailEnabled: create.announcementEmailEnabled ?? true,
          deadlineRemindersEnabled: create.deadlineRemindersEnabled ?? true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        prefs.push(row);
        return row;
      }),
    },
    announcement: {
      create: jest.fn(async ({ data }: { data: Partial<AnnouncementRow> }) => {
        const row: AnnouncementRow = {
          id: randomUUID(),
          institutionId: data.institutionId!,
          departmentId: data.departmentId ?? null,
          createdBy: data.createdBy!,
          title: data.title!,
          content: data.content!,
          category: data.category ?? 'GENERAL',
          priority: data.priority ?? NotificationPriority.NORMAL,
          status: data.status ?? AnnouncementStatus.DRAFT,
          targetRoles: data.targetRoles ?? [],
          startsAt: data.startsAt ?? null,
          publishedAt: data.publishedAt ?? null,
          expiresAt: data.expiresAt ?? null,
          archivedAt: null,
          isActive: data.isActive ?? true,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        };
        announcements.push(row);
        return {
          ...row,
          department: departments.find((d) => d.id === row.departmentId) ?? null,
          createdByUser: usersMap.get(row.createdBy),
        };
      }),
      findFirst: jest.fn(async ({ where, include }: { where: { id?: string; institutionId?: string }; include?: { reads?: { where?: { userId?: string } } } }) => {
        const row = announcements.find(
          (a) => a.id === where.id && (!where.institutionId || a.institutionId === where.institutionId) && a.deletedAt === null,
        );
        if (!row) return null;
        const readUid = include?.reads?.where?.userId;
        return {
          ...row,
          department: departments.find((d) => d.id === row.departmentId) ?? null,
          createdByUser: usersMap.get(row.createdBy),
          reads: readUid ? announcementReads.filter((r) => r.announcementId === row.id && r.userId === readUid) : [],
        };
      }),
      findMany: jest.fn(async ({ where, include }: { where: Record<string, unknown>; include?: { reads?: { where?: { userId?: string } } } }) => {
        const readUid = include?.reads?.where?.userId;
        return announcements
          .filter((a) => matchAnnouncementClause(a, where, readUid))
          .map((row) => ({
            ...row,
            department: departments.find((d) => d.id === row.departmentId) ?? null,
            createdByUser: usersMap.get(row.createdBy),
            reads: readUid ? announcementReads.filter((r) => r.announcementId === row.id && r.userId === readUid) : [],
          }));
      }),
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        announcements.filter((a) => matchAnnouncementClause(a, where)).length,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = announcements.find((a) => a.id === where.id)!;
        Object.assign(row, data, { updatedAt: new Date() });
        return {
          ...row,
          department: departments.find((d) => d.id === row.departmentId) ?? null,
          createdByUser: usersMap.get(row.createdBy),
        };
      }),
    },
    announcementRead: {
      upsert: jest.fn(async ({ where, create }: { where: { announcementId_userId: { announcementId: string; userId: string } }; create: Partial<AnnouncementReadRow> }) => {
        const existing = announcementReads.find(
          (r) =>
            r.announcementId === where.announcementId_userId.announcementId &&
            r.userId === where.announcementId_userId.userId,
        );
        if (existing) return existing;
        const row: AnnouncementReadRow = {
          id: randomUUID(),
          announcementId: create.announcementId!,
          userId: create.userId!,
          readAt: create.readAt ?? new Date(),
        };
        announcementReads.push(row);
        return row;
      }),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data })),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data })),
    },
  };

  async function tokenFor(userId: string): Promise<string> {
    const user = usersMap.get(userId)!;
    return jwtService.signAsync(
      { sub: user.id, inst: instId, sid: `sid-${user.id}`, email: user.email, type: 'access' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' },
    );
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    jwtService = moduleFixture.get<JwtService>(JwtService);
    mailService = moduleFixture.get<MailService>(MailService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    submissions = [];
    reviews = [];
    statusHistory = [];
    notifications = [];
    recipients = [];
    notifLogs = [];
    prefs = [];
    announcements = [];
    announcementReads = [];
    mailService.clearDevOutbox();
    jest.clearAllMocks();
  });

  it('delivers event-driven notifications & emails across submission/review workflow without leaking to unrelated coordinators or allowing cross-user IDOR', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const stuBToken = await tokenFor(stuBUserId);
    const coordCsAToken = await tokenFor(coordCsAUserId);
    const coordMechToken = await tokenFor(coordMechUserId);

    // 1. Student A submits achievement directly -> notifies Coordinator A (NOT Mech Coordinator or Student B)
    const subRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrAId,
        eventName: 'ACM Workshop',
        organizerName: 'ACM',
        achievementDate: '2026-10-05',
        submitNow: true,
      })
      .expect(201);
    const subId = subRes.body.data.id as string;

    const coordInbox = await request(app.getHttpServer())
      .get('/api/v1/notifications?isRead=false')
      .set('Authorization', `Bearer ${coordCsAToken}`)
      .expect(200);
    expect(coordInbox.body.data).toHaveLength(1);
    expect(coordInbox.body.data[0].type).toBe(NotificationType.ACHIEVEMENT_SUBMITTED);

    const mechInbox = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${coordMechToken}`)
      .expect(200);
    expect(mechInbox.body.data).toHaveLength(0);

    // Dev mail outbox sent email to Coord A
    expect(mailService.getDevOutbox().some((m) => m.to === 'coord.csa@college.edu')).toBe(true);

    // 2. Coordinator starts review -> Student A gets UNDER_REVIEW in-app only (no email spam)
    const emailsBeforeUnderReview = mailService.getDevOutbox().length;
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/start-review`)
      .set('Authorization', `Bearer ${coordCsAToken}`)
      .expect(201);
    expect(mailService.getDevOutbox()).toHaveLength(emailsBeforeUnderReview);

    // 3. Coordinator requests changes -> Student A gets notification + email with remarks
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/request-correction`)
      .set('Authorization', `Bearer ${coordCsAToken}`)
      .send({ remarks: 'Please attach event schedule description' })
      .expect(201);
    expect(mailService.getDevOutbox().some((m) => m.to === 'stua@college.edu' && m.text.includes('event schedule description'))).toBe(true);

    const stuUnread = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuUnread.body.data.unreadCount).toBe(2);

    const stuList = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    const notifRecId = stuList.body.data[0].id as string;

    // 4. Student B cannot read/delete Student A's notification (403 IDOR prevention)
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notifRecId}/read`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${notifRecId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Student A marks one read -> unread count drops to 1 -> mark all read -> 0 -> soft delete
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notifRecId}/read`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    const afterOneRead = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(afterOneRead.body.data.unreadCount).toBe(1);

    await request(app.getHttpServer())
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${notifRecId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    // 5. Student A disables emails & non-mandatory in-app; resubmission + approval still sends mandatory APPROVED in-app, skips email
    await request(app.getHttpServer())
      .patch('/api/v1/notification-preferences/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ emailEnabled: false, inAppEnabled: false })
      .expect(200);

    // Reject tampering extra fields on preferences (400)
    await request(app.getHttpServer())
      .patch('/api/v1/notification-preferences/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ userId: stuBUserId, emailEnabled: true })
      .expect(400);

    mailService.clearDevOutbox();
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/approve`)
      .set('Authorization', `Bearer ${coordCsAToken}`)
      .send({ remarks: 'Approved' })
      .expect(201);

    // Student A got NO email (preference respected), Coord A got resubmission email, Student A STILL got mandatory APPROVED notification!
    expect(mailService.getDevOutbox().some((m) => m.to === 'stua@college.edu')).toBe(false);
    expect(mailService.getDevOutbox().some((m) => m.to === 'coord.csa@college.edu')).toBe(true);
    const finalUnread = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(finalUnread.body.data.unreadCount).toBe(1);
  });

  it('enforces Announcement RBAC, HOD department restriction, and role/department audience visibility', async () => {
    const adminToken = await tokenFor(adminUserId);
    const hodCsToken = await tokenFor(hodCsUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const facCsToken = await tokenFor(facultyCsUserId);
    const facMechToken = await tokenFor(facultyMechUserId);
    const stuAToken = await tokenFor(stuAUserId);

    // 1. Coordinator cannot create/publish announcements (403)
    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ title: 'Unauthorized', content: 'Coordinator attempt' })
      .expect(403);

    // 2. HOD CS cannot create institution-wide (null) or Mech announcement (403)
    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({ title: 'Global Notice', content: 'Should fail for HOD' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({ title: 'Mech Notice', content: 'Should fail for CS HOD', departmentId: deptMechId })
      .expect(403);

    // 3. HOD CS creates CS Faculty-only draft -> edits -> publishes
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({
        title: 'CS Faculty Meeting',
        content: 'Agenda draft',
        departmentId: deptCsId,
        targetRoles: [RoleCode.FACULTY],
        priority: NotificationPriority.HIGH,
      })
      .expect(201);
    const annHodId = draftRes.body.data.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/announcements/${annHodId}`)
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({ content: 'Updated CS faculty evaluation agenda' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/announcements/${annHodId}/publish`)
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({})
      .expect(201);

    // CS Faculty sees it & marks read; CS Student & Mech Faculty do NOT see it and get 403 on detail
    const facCsFeed = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${facCsToken}`)
      .expect(200);
    expect(facCsFeed.body.data).toHaveLength(1);
    expect(facCsFeed.body.data[0].isRead).toBe(false);

    await request(app.getHttpServer())
      .post(`/api/v1/announcements/${annHodId}/read`)
      .set('Authorization', `Bearer ${facCsToken}`)
      .expect(201);

    const facCsFeedAfterRead = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${facCsToken}`)
      .expect(200);
    expect(facCsFeedAfterRead.body.data[0].isRead).toBe(true);

    const stuFeed = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuFeed.body.data).toHaveLength(0);
    await request(app.getHttpServer())
      .get(`/api/v1/announcements/${annHodId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    const facMechFeed = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${facMechToken}`)
      .expect(200);
    expect(facMechFeed.body.data).toHaveLength(0);
    await request(app.getHttpServer())
      .get(`/api/v1/announcements/${annHodId}`)
      .set('Authorization', `Bearer ${facMechToken}`)
      .expect(403);

    // 4. College Admin publishes HIGH priority institution-wide announcement -> visible to Student A -> archived hides it
    const globalAnn = await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Annual Convocation & Achievement Showcase',
        content: 'All departments and students invited.',
        priority: NotificationPriority.HIGH,
        publishNow: true,
      })
      .expect(201);
    const globalAnnId = globalAnn.body.data.id as string;

    const stuFeed2 = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuFeed2.body.data).toHaveLength(1);
    expect(stuFeed2.body.data[0].id).toBe(globalAnnId);

    await request(app.getHttpServer())
      .post(`/api/v1/announcements/${globalAnnId}/archive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    const stuFeedAfterArchive = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuFeedAfterArchive.body.data).toHaveLength(0);
  });
});
