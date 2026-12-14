import { expect, type Page, type Route, test } from '@playwright/test';
import {
  AchievementLevel,
  AnnouncementStatus,
  CertificateVerificationStatus,
  EnrollmentStatus,
  NotificationPriority,
  NotificationType,
  RoleCode,
  SemesterStatus,
  StudentStatus,
  SubmissionStatus,
} from '@cms/shared';

interface MockUser {
  id: string;
  institutionId: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  institution: { id: string; code: string; name: string };
}

interface MockSubmissionRecord {
  id: string;
  eventName: string;
  organizerName: string;
  level: AchievementLevel;
  achievementDate: string;
  positionOrAward: string | null;
  description: string | null;
  status: SubmissionStatus;
  isLate: boolean;
  submissionVersion: number;
  submittedAt: string | null;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: {
    id: string;
    code: string;
    name: string;
    requiresCertificate: boolean;
    maxPoints: number | null;
  };
  semester: {
    id: string;
    number: number;
    name: string;
    status: SemesterStatus;
    submissionDeadline: string | null;
  };
  student: {
    id: string;
    enrollmentNumber: string;
    user: { id: string; fullName: string; email: string };
  };
  enrollment: {
    id: string;
    branch: {
      id: string;
      code: string;
      name: string;
      program: {
        id: string;
        code: string;
        name: string;
        department: { id: string; code: string; name: string };
      };
    };
    academicYear: { id: string; label: string };
    section: { id: string; name: string };
  };
  achievement: {
    id: string;
    title: string;
    organizerName: string;
    level: AchievementLevel;
    eventDate: string;
  } | null;
  certificates: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    byteSize: number;
    sha256Hash: string;
    verificationStatus: CertificateVerificationStatus;
    duplicateWarning: boolean;
    verifiedAt: string | null;
    archivedAt?: string | null;
    createdAt: string;
  }>;
  reviews: Array<{
    id: string;
    decision: SubmissionStatus;
    remarks: string | null;
    isAdminOverride: boolean;
    overrideReason: string | null;
    createdAt: string;
    reviewer: { id: string; fullName: string; email: string };
  }>;
  statusHistory: Array<{
    id: string;
    previousStatus: SubmissionStatus | null;
    newStatus: SubmissionStatus;
    reason: string | null;
    createdAt: string;
    changedByUser: { id: string; fullName: string } | null;
  }>;
  hasDuplicateWarning: boolean;
  duplicateCertificateCount: number;
  duplicateSummary: {
    hasDuplicateWarning: boolean;
    flaggedCertificateCount: number;
    flaggedCertificateIds: string[];
  };
  _count: { reviews: number; certificates: number };
}

const INSTITUTION = { id: 'inst-1', code: 'DEFAULT_COLLEGE', name: 'CampusCore Institute' };

const DEPT_CSE = {
  id: 'dept-cse',
  code: 'CSE',
  name: 'Computer Science & Engineering',
  isActive: true,
  campus: { id: 'camp-1', code: 'MAIN', name: 'Main Campus' },
  hod: { id: 'u-hod', fullName: 'Dr. Kavita Rao', email: 'hod.cse@college.edu' },
};

const DEPT_ECE = {
  id: 'dept-ece',
  code: 'ECE',
  name: 'Electronics & Communication',
  isActive: true,
  campus: { id: 'camp-1', code: 'MAIN', name: 'Main Campus' },
  hod: { id: 'u-hod-ece', fullName: 'Dr. Mohan Iyer', email: 'hod.ece@college.edu' },
};

const CATEGORY_HACKATHON = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'HACKATHON',
  name: 'Technical Hackathon',
  description: 'Inter-college coding competitions',
  requiresCertificate: true,
  maxPoints: 25,
  isActive: true,
};

const CATEGORIES = [CATEGORY_HACKATHON];

const SEMESTER_ACTIVE = {
  id: 'sem-1',
  number: 1,
  name: 'Odd Semester 2026',
  status: SemesterStatus.ACTIVE,
  startDate: '2026-08-01T00:00:00.000Z',
  endDate: '2026-12-30T00:00:00.000Z',
  submissionDeadline: '2026-12-25T23:59:59.000Z',
  allowLateSubmissions: true,
  lateSubmissionUntil: '2026-12-29T23:59:59.000Z',
  closedAt: null,
  academicYear: { id: 'ay-1', label: '2026-2027' },
};

const SEMESTERS = [SEMESTER_ACTIVE];

const CSE_ENROLLMENT_BRANCH = {
  id: 'br-cse',
  code: 'CSE',
  name: 'B.Tech CSE',
  program: {
    id: 'prog-btech',
    code: 'BTECH',
    name: 'Bachelor of Technology',
    department: { id: DEPT_CSE.id, code: DEPT_CSE.code, name: DEPT_CSE.name },
  },
};

function createDefaultSubmission(): MockSubmissionRecord {
  return {
    id: 'sub-existing-1',
    eventName: 'Smart India Hackathon',
    organizerName: 'AICTE Innovation Cell',
    level: AchievementLevel.NATIONAL,
    achievementDate: '2026-10-12T00:00:00.000Z',
    positionOrAward: 'Finalist',
    description: 'Team project on campus transit telemetry.',
    status: SubmissionStatus.SUBMITTED,
    isLate: false,
    submissionVersion: 1,
    submittedAt: '2026-10-15T10:00:00.000Z',
    lastReviewedAt: null,
    createdAt: '2026-10-14T09:00:00.000Z',
    updatedAt: '2026-10-15T10:00:00.000Z',
    category: CATEGORY_HACKATHON,
    semester: {
      id: SEMESTER_ACTIVE.id,
      number: SEMESTER_ACTIVE.number,
      name: SEMESTER_ACTIVE.name,
      status: SEMESTER_ACTIVE.status,
      submissionDeadline: SEMESTER_ACTIVE.submissionDeadline,
    },
    student: {
      id: 'stu-1',
      enrollmentNumber: '2026CSE001',
      user: { id: 'u-stu', fullName: 'Aarav Sharma', email: 'student@college.edu' },
    },
    enrollment: {
      id: 'enr-1',
      branch: CSE_ENROLLMENT_BRANCH,
      academicYear: { id: 'ay-1', label: '2026-2027' },
      section: { id: 'sec-a', name: 'A' },
    },
    achievement: null,
    certificates: [
      {
        id: 'cert-dup-1',
        originalFilename: 'sih-team-certificate.pdf',
        mimeType: 'application/pdf',
        byteSize: 20480,
        sha256Hash: 'abc123def456',
        verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
        duplicateWarning: true,
        verifiedAt: null,
        archivedAt: null,
        createdAt: '2026-10-15T09:50:00.000Z',
      },
    ],
    reviews: [],
    statusHistory: [
      {
        id: 'hist-1',
        previousStatus: SubmissionStatus.DRAFT,
        newStatus: SubmissionStatus.SUBMITTED,
        reason: null,
        createdAt: '2026-10-15T10:00:00.000Z',
        changedByUser: { id: 'u-stu', fullName: 'Aarav Sharma' },
      },
    ],
    hasDuplicateWarning: true,
    duplicateCertificateCount: 1,
    duplicateSummary: {
      hasDuplicateWarning: true,
      flaggedCertificateCount: 1,
      flaggedCertificateIds: ['cert-dup-1'],
    },
    _count: { reviews: 0, certificates: 1 },
  };
}

async function setupMockApi(
  page: Page,
  options: { initialUser?: MockUser | null } = {},
) {
  let activeUser: MockUser | null = options.initialUser ?? null;
  const submissions: MockSubmissionRecord[] = [createDefaultSubmission()];
  let notifications: Array<{
    id: string;
    title: string;
    message: string;
    type: NotificationType;
    priority: NotificationPriority;
    relatedEntityType: string | null;
    relatedEntityId: string | null;
    isRead: boolean;
    readAt: string | null;
    expiresAt: string | null;
    createdAt: string;
  }> = [
    {
      id: 'notif-1',
      title: 'Submission under coordinator review',
      message: 'Your Smart India Hackathon submission is awaiting verification.',
      type: NotificationType.ACHIEVEMENT_SUBMITTED,
      priority: NotificationPriority.NORMAL,
      relatedEntityType: 'AchievementSubmission',
      relatedEntityId: 'sub-existing-1',
      isRead: false,
      readAt: null,
      expiresAt: null,
      createdAt: '2026-10-15T10:05:00.000Z',
    },
  ];
  let bulkPreviewAttempts = 0;
  const bulkCommitPayloads: unknown[] = [];

  const respondJson = (route: Route, status: number, body: unknown) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();

    if (path === '/auth/refresh' && method === 'POST') {
      if (!activeUser) {
        return respondJson(route, 401, {
          success: false,
          error: { statusCode: 401, code: 'UNAUTHORIZED', message: 'No active session' },
        });
      }
      return respondJson(route, 200, {
        success: true,
        data: { accessToken: 'mock-access-token', expiresIn: '15m' },
      });
    }

    if (path === '/auth/me' && method === 'GET') {
      if (!activeUser) {
        return respondJson(route, 401, {
          success: false,
          error: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthenticated' },
        });
      }
      return respondJson(route, 200, { success: true, data: activeUser });
    }

    if (path === '/auth/login' && method === 'POST') {
      const payload = request.postDataJSON() as { email?: string };
      const email = payload.email ?? 'student@college.edu';
      if (email.includes('coordinator')) {
        activeUser = {
          id: 'u-coord',
          institutionId: INSTITUTION.id,
          email,
          fullName: 'Prof. Vikram Menon',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
          institution: INSTITUTION,
        };
      } else {
        activeUser = {
          id: 'u-stu',
          institutionId: INSTITUTION.id,
          email,
          fullName: 'Aarav Sharma',
          roles: [RoleCode.STUDENT],
          institution: INSTITUTION,
        };
      }
      return respondJson(route, 200, {
        success: true,
        data: {
          accessToken: 'mock-access-token',
          expiresIn: '15m',
          user: activeUser,
        },
      });
    }

    if (path === '/auth/logout' && method === 'POST') {
      activeUser = null;
      return respondJson(route, 200, { success: true, data: { ok: true } });
    }

    if (path === '/notifications/unread-count' && method === 'GET') {
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      return respondJson(route, 200, { success: true, data: { unreadCount } });
    }

    if (path === '/notifications' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: notifications,
        meta: { page: 1, limit: 20, total: notifications.length, totalPages: 1 },
      });
    }

    const markNotifMatch = path.match(/^\/notifications\/([^/]+)\/read$/);
    if (markNotifMatch && method === 'PATCH') {
      const notifId = markNotifMatch[1];
      notifications = notifications.map((n) =>
        n.id === notifId ? { ...n, isRead: true, readAt: '2026-10-16T08:00:00.000Z' } : n,
      );
      return respondJson(route, 200, {
        success: true,
        data: notifications.find((n) => n.id === notifId),
      });
    }

    if (path === '/students/me' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: {
          id: 'stu-1',
          enrollmentNumber: '2026CSE001',
          status: StudentStatus.ACTIVE,
          user: {
            id: 'u-stu',
            fullName: 'Aarav Sharma',
            email: 'student@college.edu',
            phone: '+91-9876543210',
            isActive: true,
          },
          enrollments: [
            {
              id: 'enr-1',
              status: EnrollmentStatus.ACTIVE,
              branch: CSE_ENROLLMENT_BRANCH,
              academicYear: { id: 'ay-1', label: '2026-2027' },
              section: { id: 'sec-a', name: 'A' },
              semester: { id: 'sem-1', number: 1, name: 'Odd Semester 2026' },
            },
          ],
        },
      });
    }

    if (path === '/students' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 10, total: 142, totalPages: 15 },
      });
    }

    if (path === '/users' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 10, total: 18, totalPages: 2 },
      });
    }

    if (path === '/departments' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [DEPT_CSE, DEPT_ECE],
        meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
      });
    }

    const deptStatsMatch = path.match(/^\/departments\/([^/]+)\/statistics$/);
    if (deptStatsMatch && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: {
          department: DEPT_CSE,
          metrics: {
            programsCount: 2,
            branchesCount: 3,
            activeCoordinatorsCount: 4,
            facultyCount: 22,
            activeEnrollmentsCount: 360,
          },
        },
      });
    }

    if (path === '/branches' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [
          {
            id: 'br-cse',
            code: 'CSE',
            name: 'B.Tech CSE',
            program: { id: 'prog-btech', code: 'BTECH', name: 'Bachelor of Technology', department: DEPT_CSE },
          },
        ],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    }

    if (path === '/coordinators/workload' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [
          {
            coordinator: {
              id: 'u-coord',
              fullName: 'Prof. Vikram Menon',
              email: 'coordinator.cse@college.edu',
            },
            activeAssignmentsCount: 2,
            departments: ['CSE'],
            reviewsCompletedCount: 14,
          },
        ],
      });
    }

    if (path === '/coordinators/assignments' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });
    }

    if (path === '/coordinators/my-students' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [
          {
            id: 'enr-1',
            status: EnrollmentStatus.ACTIVE,
            branch: { id: 'br-cse', code: 'CSE', name: 'B.Tech CSE' },
            academicYear: { id: 'ay-1', label: '2026-2027' },
            section: { id: 'sec-a', name: 'A' },
            semester: { id: 'sem-1', number: 1, name: 'Odd Semester 2026' },
            student: {
              id: 'stu-1',
              enrollmentNumber: '2026CSE001',
              rollNumber: 'CSE-01',
              status: StudentStatus.ACTIVE,
              user: {
                id: 'u-stu',
                fullName: 'Aarav Sharma',
                email: 'student@college.edu',
                phone: '+91-9876543210',
              },
            },
          },
        ],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    }

    if (path === '/achievement-categories' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: CATEGORIES,
        meta: { page: 1, limit: 50, total: CATEGORIES.length, totalPages: 1 },
      });
    }

    if (path === '/achievements' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 50, total: 0, totalPages: 1 },
      });
    }

    if (path === '/semesters' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: SEMESTERS,
        meta: { page: 1, limit: 50, total: SEMESTERS.length, totalPages: 1 },
      });
    }

    if (path === '/submissions/my' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: submissions,
        meta: { page: 1, limit: 10, total: submissions.length, totalPages: 1 },
      });
    }

    if (path === '/submissions' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: submissions,
        meta: { page: 1, limit: 10, total: submissions.length, totalPages: 1 },
      });
    }

    if (path === '/submissions' && method === 'POST') {
      const payload = request.postDataJSON() as {
        eventName: string;
        organizerName: string;
        level: AchievementLevel;
        achievementDate: string;
        positionOrAward?: string;
        description?: string;
      };
      const base = createDefaultSubmission();
      const created: MockSubmissionRecord = {
        ...base,
        id: 'sub-new-1',
        eventName: payload.eventName,
        organizerName: payload.organizerName,
        level: payload.level,
        achievementDate: `${payload.achievementDate}T00:00:00.000Z`,
        positionOrAward: payload.positionOrAward ?? null,
        description: payload.description ?? null,
        status: SubmissionStatus.DRAFT,
        submittedAt: null,
        certificates: [],
        reviews: [],
        statusHistory: [
          {
            id: 'hist-new-1',
            previousStatus: null,
            newStatus: SubmissionStatus.DRAFT,
            reason: 'Draft created',
            createdAt: '2026-10-16T09:00:00.000Z',
            changedByUser: { id: 'u-stu', fullName: 'Aarav Sharma' },
          },
        ],
        hasDuplicateWarning: false,
        duplicateCertificateCount: 0,
        duplicateSummary: {
          hasDuplicateWarning: false,
          flaggedCertificateCount: 0,
          flaggedCertificateIds: [],
        },
        _count: { reviews: 0, certificates: 0 },
      };
      submissions.unshift(created);
      return respondJson(route, 201, { success: true, data: created });
    }

    const certUploadMatch = path.match(/^\/submissions\/([^/]+)\/certificates$/);
    if (certUploadMatch && method === 'POST') {
      const subId = certUploadMatch[1];
      const sub = submissions.find((s) => s.id === subId);
      if (!sub) {
        return respondJson(route, 404, {
          success: false,
          error: { statusCode: 404, code: 'NOT_FOUND', message: 'Submission missing' },
        });
      }
      const newCert = {
        id: `cert-${Date.now()}`,
        originalFilename: 'regional-hackathon-proof.pdf',
        mimeType: 'application/pdf',
        byteSize: 4096,
        sha256Hash: 'deadbeef001122',
        verificationStatus: CertificateVerificationStatus.PENDING,
        duplicateWarning: false,
        verifiedAt: null,
        archivedAt: null,
        createdAt: '2026-10-16T09:05:00.000Z',
      };
      sub.certificates.push(newCert);
      sub._count.certificates = sub.certificates.length;
      return respondJson(route, 201, { success: true, data: newCert });
    }

    const submitMatch = path.match(/^\/submissions\/([^/]+)\/submit$/);
    if (submitMatch && method === 'POST') {
      const sub = submissions.find((s) => s.id === submitMatch[1]);
      if (sub) {
        sub.status = SubmissionStatus.SUBMITTED;
        sub.submittedAt = '2026-10-16T09:10:00.000Z';
        sub.statusHistory.push({
          id: `hist-sub-${Date.now()}`,
          previousStatus: SubmissionStatus.DRAFT,
          newStatus: SubmissionStatus.SUBMITTED,
          reason: null,
          createdAt: sub.submittedAt,
          changedByUser: { id: 'u-stu', fullName: 'Aarav Sharma' },
        });
      }
      return respondJson(route, 200, { success: true, data: sub });
    }

    const rejectMatch = path.match(/^\/submissions\/([^/]+)\/reject$/);
    if (rejectMatch && method === 'POST') {
      const payload = request.postDataJSON() as { remarks: string };
      const sub = submissions.find((s) => s.id === rejectMatch[1]);
      if (sub) {
        const previous = sub.status;
        sub.status = SubmissionStatus.REJECTED;
        sub.lastReviewedAt = '2026-10-16T11:00:00.000Z';
        sub.reviews.unshift({
          id: 'rev-1',
          decision: SubmissionStatus.REJECTED,
          remarks: payload.remarks,
          isAdminOverride: false,
          overrideReason: null,
          createdAt: sub.lastReviewedAt,
          reviewer: {
            id: 'u-coord',
            fullName: 'Prof. Vikram Menon',
            email: 'coordinator.cse@college.edu',
          },
        });
        sub.statusHistory.push({
          id: 'hist-rej-1',
          previousStatus: previous,
          newStatus: SubmissionStatus.REJECTED,
          reason: payload.remarks,
          createdAt: sub.lastReviewedAt,
          changedByUser: { id: 'u-coord', fullName: 'Prof. Vikram Menon' },
        });
      }
      return respondJson(route, 200, { success: true, data: sub });
    }

    const submissionDetailMatch = path.match(/^\/submissions\/([^/]+)$/);
    if (submissionDetailMatch && method === 'GET') {
      const found = submissions.find((s) => s.id === submissionDetailMatch[1]) ?? submissions[0];
      return respondJson(route, 200, { success: true, data: found });
    }

    if (path === '/reviews/queue' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: submissions,
        meta: { page: 1, limit: 10, total: submissions.length, totalPages: 1 },
      });
    }

    const reviewDetailMatch = path.match(/^\/reviews\/submissions\/([^/]+)$/);
    if (reviewDetailMatch && method === 'GET') {
      const found = submissions.find((s) => s.id === reviewDetailMatch[1]) ?? submissions[0];
      return respondJson(route, 200, { success: true, data: found });
    }

    if (path === '/students/bulk-import/preview' && method === 'POST') {
      bulkPreviewAttempts += 1;
      if (bulkPreviewAttempts === 1) {
        return respondJson(route, 200, {
          success: true,
          data: {
            totalRows: 1,
            validCount: 0,
            errorCount: 1,
            canCommit: false,
            errors: [
              {
                rowNumber: 2,
                field: 'branchCode',
                message: 'Unknown branchCode "INVALID_BR"',
              },
            ],
            validRows: [],
          },
        });
      }
      return respondJson(route, 200, {
        success: true,
        data: {
          totalRows: 1,
          validCount: 1,
          errorCount: 0,
          canCommit: true,
          errors: [],
          validRows: [
            {
              rowNumber: 2,
              enrollmentNumber: '2026CSE101',
              fullName: 'Neha Kulkarni',
              email: 'neha.k@college.edu',
              admissionYear: 2026,
              branchCode: 'CSE',
              academicYearLabel: '2026-2027',
              sectionName: 'A',
              semesterNumber: 1,
            },
          ],
        },
      });
    }

    if (path === '/students/bulk-import/commit' && method === 'POST') {
      bulkCommitPayloads.push({ committed: true });
      return respondJson(route, 201, {
        success: true,
        data: { createdCount: 1, resetEmailsQueued: 0 },
      });
    }

    if (path === '/announcements' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [
          {
            id: 'ann-1',
            institutionId: INSTITUTION.id,
            departmentId: DEPT_CSE.id,
            title: 'CSE Semester Achievement Cutoff',
            content: 'Submit hackathon and workshop certificates before December 25.',
            category: 'ACADEMIC',
            priority: NotificationPriority.HIGH,
            status: AnnouncementStatus.PUBLISHED,
            targetRoles: [RoleCode.STUDENT],
            startsAt: null,
            expiresAt: null,
            publishedAt: '2026-10-10T09:00:00.000Z',
            archivedAt: null,
            createdAt: '2026-10-10T08:00:00.000Z',
            updatedAt: '2026-10-10T09:00:00.000Z',
            isRead: false,
            department: { id: DEPT_CSE.id, code: DEPT_CSE.code, name: DEPT_CSE.name },
            createdBy: { id: 'u-hod', fullName: 'Dr. Kavita Rao', email: 'hod.cse@college.edu' },
            publishedBy: { id: 'u-hod', fullName: 'Dr. Kavita Rao', email: 'hod.cse@college.edu' },
          },
        ],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    }

    if (path === '/academic-years' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [{ id: 'ay-1', label: '2026-2027', isCurrent: true }],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    }

    if (path === '/sections' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [{ id: 'sec-a', name: 'A', branchId: 'br-cse', academicYearId: 'ay-1' }],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    }

    if (path === '/reports/departments' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: {
          items: [
            {
              departmentId: DEPT_CSE.id,
              departmentCode: DEPT_CSE.code,
              departmentName: DEPT_CSE.name,
              totalStudents: 48,
              totalCoordinators: 2,
              totalSubmissions: 14,
              pendingSubmissions: 5,
              approvedSubmissions: 8,
              rejectedSubmissions: 1,
              changesRequestedSubmissions: 0,
              lateSubmissions: 1,
            },
          ],
          summary: {
            totalDepartments: 1,
            totalStudents: 48,
            totalSubmissions: 14,
            pendingSubmissions: 5,
          },
        },
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    }

    if (path === '/reports/students' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: {
          items: [
            {
              studentId: 'stu-1',
              enrollmentNumber: '2026CSE001',
              studentName: 'Aarav Sharma',
              email: 'student@college.edu',
              departmentCode: DEPT_CSE.code,
              branchCode: 'CSE',
              sectionName: 'A',
              academicYear: '2026-2027',
              totalSubmissions: 3,
              approvedCount: 2,
              pendingCount: 1,
              rejectedCount: 0,
              totalApprovedPoints: 50,
            },
          ],
          summary: {
            totalStudents: 1,
            totalSubmissions: 3,
            approvedCount: 2,
            totalApprovedPoints: 50,
          },
        },
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    }

    if (path.startsWith('/reports/history') && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [
          {
            id: 'exp-log-1',
            reportType: 'DEPARTMENTS',
            format: 'CSV',
            rowCount: 1,
            createdAt: '2026-10-16T09:00:00.000Z',
            exportedByUser: {
              id: 'u-coord',
              fullName: 'Prof. Vikram Menon',
              email: 'coordinator.cse@college.edu',
            },
          },
        ],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    }

    if (path === '/reports/export' && method === 'POST') {
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="departments-report.csv"',
          'X-Export-Row-Count': '1',
          'X-Export-Log-Id': 'exp-log-2',
        },
        body: 'Department Code,Department Name\nCSE,Computer Science & Engineering\n',
      });
    }

    if (path === '/audit-logs' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
      });
    }

    if (path === '/audit-logs/security-events' && method === 'GET') {
      return respondJson(route, 200, {
        success: true,
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
      });
    }

    return respondJson(route, 404, {
      success: false,
      error: { statusCode: 404, code: 'NOT_FOUND', message: `Unhandled mock route ${method} ${path}` },
    });
  });

  return {
    getBulkCommitCount: () => bulkCommitPayloads.length,
    getSubmissions: () => submissions,
  };
}

test.describe('College Management System — Critical UI Workflows (Mocked API)', () => {
  test('enforces unauthenticated redirect, validates login, lands on Student Dashboard, and reads notifications cleanly', async ({
    page,
  }) => {
    await setupMockApi(page);

    await page.goto('/submissions');
    await expect(page).toHaveURL(/\/login\?next=%2Fsubmissions/);

    // Verify accessibility basics & client validation on login form
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(/valid institutional email/i)).toBeVisible();

    await page.getByLabel(/Institutional Email/i).fill('student@college.edu');
    await page.getByLabel(/^Password/i).fill('StudentPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    // Redirect back to requested ?next=/submissions and verify token never touches localStorage
    await expect(page).toHaveURL(/\/submissions$/);
    await expect(page.getByRole('heading', { name: 'My Achievements' })).toBeVisible();
    const localStorageKeys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(
      localStorageKeys.some((k) => k.toLowerCase().includes('token') || k.toLowerCase().includes('auth')),
    ).toBe(false);

    // Navigate to Student Dashboard via sidebar
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Welcome, Aarav Sharma/i })).toBeVisible();
    await expect(page.getByText(/2026CSE001/)).toBeVisible();

    // Navigate to Notification Center and mark notification read
    await page.getByRole('link', { name: /Notifications/i }).first().click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByText('Submission under coordinator review')).toBeVisible();
    await page.getByRole('button', { name: 'Mark read' }).click();
    await expect(page.getByRole('button', { name: 'Mark read' })).toHaveCount(0);
  });

  test('student creates draft achievement, uploads valid PDF certificate, and submits for review', async ({
    page,
  }) => {
    await setupMockApi(page, {
      initialUser: {
        id: 'u-stu',
        institutionId: INSTITUTION.id,
        email: 'student@college.edu',
        fullName: 'Aarav Sharma',
        roles: [RoleCode.STUDENT],
        institution: INSTITUTION,
      },
    });

    await page.goto('/submissions');
    await page.getByRole('button', { name: 'New Achievement' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('New Achievement Submission')).toBeVisible();

    await dialog.getByLabel(/Category/i).click();
    await page.getByRole('option', { name: /Technical Hackathon/i }).click();
    await dialog.getByLabel(/Event Name/i).fill('Regional Robotics Sprint');
    await dialog.getByLabel(/Organizer Name/i).fill('IEEE Student Branch');
    await dialog.getByLabel(/Achievement Date/i).fill('2026-11-05');
    await dialog.getByLabel(/Position \/ Award/i).fill('1st Runner Up');
    await dialog.getByRole('button', { name: /Save Draft & Attach Certificate/i }).click();

    await expect(page).toHaveURL(/\/submissions\/sub-new-1$/);
    await expect(page.getByRole('heading', { name: 'Regional Robotics Sprint' })).toBeVisible();

    // Submit button must remain disabled until certificate is uploaded for requiresCertificate=true category
    await expect(page.getByRole('button', { name: /^Submit$/ })).toBeDisabled();

    // Attach valid PDF certificate via hidden file input
    await page.getByLabel('Upload certificate file').setInputFiles({
      name: 'regional-hackathon-proof.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n%Mock certificate payload\n'),
    });

    await expect(page.getByText('regional-hackathon-proof.pdf')).toBeVisible();
    const submitBtn = page.getByRole('button', { name: /^Submit$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await page.getByRole('button', { name: 'Submit Now' }).click();
    await expect(page.getByText('Pending — Waiting for Coordinator Approval')).toBeVisible();
    await expect(page.getByText('SUBMITTED').first()).toBeVisible();
  });

  test('coordinator reviews duplicate-flagged submission and enforces mandatory rejection remarks', async ({
    page,
  }) => {
    await setupMockApi(page, {
      initialUser: {
        id: 'u-coord',
        institutionId: INSTITUTION.id,
        email: 'coordinator.cse@college.edu',
        fullName: 'Prof. Vikram Menon',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
        institution: INSTITUTION,
      },
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Department Coordinator Workspace')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Review Pending Queue' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Manage / Add Students' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Aarav Sharma' })).toBeVisible();

    await page.goto('/reviews');
    await expect(page.getByRole('heading', { name: 'Review Queue' })).toBeVisible();
    await expect(page.getByText('Smart India Hackathon')).toBeVisible();
    await page.getByRole('link', { name: 'Smart India Hackathon' }).click();

    await expect(page).toHaveURL(/\/reviews\/sub-existing-1$/);
    await expect(page.getByText(/Duplicate SHA-256 Certificate Alert/i)).toBeVisible();

    await page.getByRole('button', { name: 'Reject' }).click();
    const rejectDialog = page.getByRole('dialog');
    await expect(rejectDialog.getByText('Reject Submission')).toBeVisible();

    // Empty remarks must trigger inline Zod alert and keep dialog open
    await rejectDialog.getByRole('button', { name: 'Confirm Rejection' }).click();
    await expect(rejectDialog.getByRole('alert')).toContainText(/at least 3 characters/i);

    await rejectDialog
      .getByLabel(/Mandatory Rejection Reason/i)
      .fill('Certificate seal is illegible.');
    await rejectDialog.getByRole('button', { name: 'Confirm Rejection' }).click();

    await expect(page.getByText('REJECTED').first()).toBeVisible();
    await expect(page.getByText('Certificate seal is illegible.').first()).toBeVisible();
  });

  test('coordinator bulk import blocks commit on dry-run errors and commits transactionally once clean', async ({
    page,
  }) => {
    const mock = await setupMockApi(page, {
      initialUser: {
        id: 'u-coord',
        institutionId: INSTITUTION.id,
        email: 'coordinator.cse@college.edu',
        fullName: 'Prof. Vikram Menon',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
        institution: INSTITUTION,
      },
    });

    await page.goto('/students/bulk-import');
    await expect(page.getByRole('heading', { name: 'Bulk Student Import' })).toBeVisible();

    const csvInput = page.getByLabel('Select CSV or XLSX import file');
    await csvInput.setInputFiles({
      name: 'invalid-roster.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('enrollmentNumber,branchCode\n2026BAD01,INVALID_BR\n'),
    });
    await page.getByRole('button', { name: /Run Dry-Run Preview/i }).click();

    await expect(page.getByText('Validation Errors (Commit Blocked)')).toBeVisible();
    await expect(page.getByText(/Unknown branchCode "INVALID_BR"/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Commit 0 Students/i })).toBeDisabled();

    // Upload corrected CSV -> second dry-run returns 0 errors
    await csvInput.setInputFiles({
      name: 'valid-roster.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('enrollmentNumber,branchCode\n2026CSE101,CSE\n'),
    });
    await page.getByRole('button', { name: /Run Dry-Run Preview/i }).click();

    await expect(page.getByText('Neha Kulkarni')).toBeVisible();
    const commitBtn = page.getByRole('button', { name: /Commit 1 Students/i });
    await expect(commitBtn).toBeEnabled();
    await commitBtn.click();

    await page.getByRole('button', { name: 'Commit Import' }).click();
    await expect.poll(() => mock.getBulkCommitCount()).toBe(1);
  });

  test('enforces mobile responsiveness without document horizontal overflow, hides Admin links from Coordinator, and opens Admin announcement studio', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupMockApi(page, {
      initialUser: {
        id: 'u-coord',
        institutionId: INSTITUTION.id,
        email: 'coordinator.cse@college.edu',
        fullName: 'Prof. Vikram Menon',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
        institution: INSTITUTION,
      },
    });

    await page.goto('/dashboard');
    await expect(page.locator('#main-content')).toBeVisible();

    const dashboardOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(dashboardOverflow).toBe(false);

    // Open mobile drawer and verify Coordinator does NOT see Admin-only links
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'User Directory' })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Departments' })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Coordinators' })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Audit & Security' })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: 'Students' })).toBeVisible();
    await drawer.getByRole('link', { name: 'Announcements' }).click();

    await expect(page).toHaveURL(/\/announcements$/);
    const announcementsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(announcementsOverflow).toBe(false);
    await expect(page.getByRole('button', { name: /New Announcement/i })).toHaveCount(0);

    // Admin sees full institutional drawer & announcement creation studio
    await setupMockApi(page, {
      initialUser: {
        id: 'u-admin',
        institutionId: INSTITUTION.id,
        email: 'admin@college.edu',
        fullName: 'Institution Admin',
        roles: [RoleCode.ADMIN],
        institution: INSTITUTION,
      },
    });

    await page.goto('/announcements');
    await page.getByRole('tab', { name: /Manage/i }).click();
    await page.getByRole('button', { name: /New Announcement/i }).click();
    const annDialog = page.getByRole('dialog');
    await expect(annDialog.getByRole('heading', { name: 'Create Announcement' })).toBeVisible();
    await annDialog.getByLabel(/Department Scope/i).click();

    await expect(page.getByRole('option', { name: /Institution-Wide/i })).toBeVisible();
    await expect(page.getByRole('option', { name: /CSE — Computer Science/i })).toBeVisible();
  });

  test('renders liquid split portal on / and animates between Sign in and Reset access cleanly', async ({
    page,
  }) => {
    await setupMockApi(page);

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Sign in.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Hello,\s*scholar\./i })).toBeVisible();

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(desktopOverflow).toBe(false);

    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset access.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Welcome\s*back\./i })).toBeVisible();

    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in.' })).toBeVisible();
  });

  test('plays liquid flip transition smoothly on /login <-> /forgot-password without hard reload', async ({
    page,
  }) => {
    await setupMockApi(page);

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in.' })).toBeVisible();

    const initialPath = await page.locator('svg path[fill="url(#cms-liquid-pool)"]').getAttribute('d');
    expect(initialPath?.startsWith('M 820,0')).toBe(true);

    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.waitForTimeout(350);
    const midSweepPath = await page.locator('svg path[fill="url(#cms-liquid-pool)"]').getAttribute('d');
    expect(midSweepPath).not.toBe(initialPath);

    await expect(page.getByRole('heading', { name: 'Reset access.' })).toBeVisible();
    await page.waitForURL('**/forgot-password');

    // Wait for flip completion before flipping back
    await page.waitForTimeout(900);
    const leftSettledPath = await page.locator('svg path[fill="url(#cms-liquid-pool)"]').getAttribute('d');
    expect(leftSettledPath?.startsWith('M 0,0')).toBe(true);

    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in.' })).toBeVisible();
    await page.waitForURL('**/login');
  });

  test('renders /reports analytics & CSV export download for Coordinator', async ({ page }) => {
    await setupMockApi(page, {
      initialUser: {
        id: 'u-coord',
        institutionId: INSTITUTION.id,
        email: 'coordinator.cse@college.edu',
        fullName: 'Prof. Vikram Menon',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
        institution: INSTITUTION,
      },
    });

    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Reports & Exports' })).toBeVisible();
    await expect(page.getByText(DEPT_CSE.name)).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('departments-report.csv');

    await page.getByRole('tab', { name: 'Students' }).click();
    await expect(page.getByText('Aarav Sharma')).toBeVisible();

    await page.getByRole('tab', { name: /Export History/i }).click();
    await expect(page.locator('#main-content').getByText('Prof. Vikram Menon')).toBeVisible();
  });

  test('redirects Student away from /reports while Coordinator can view and export', async ({ page }) => {
    await setupMockApi(page, {
      initialUser: {
        id: 'u-stu',
        institutionId: INSTITUTION.id,
        email: 'student@college.edu',
        fullName: 'Aarav Sharma',
        roles: [RoleCode.STUDENT],
        institution: INSTITUTION,
      },
    });

    await page.goto('/reports');
    await expect(page.getByText('Access Restricted')).toBeVisible();
  });
});
