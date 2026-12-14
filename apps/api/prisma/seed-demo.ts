import * as argon2 from 'argon2';
import {
  AchievementLevel,
  EnrollmentStatus,
  PrismaClient,
  RoleCode,
  SemesterStatus,
  StudentStatus,
  SubmissionStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

const DEPARTMENT_SPECS = [
  { code: 'IT', name: 'Information Technology' },
  { code: 'DS', name: 'Data Science' },
] as const;

const PROGRAM_SPECS = [
  { code: 'BTECH_IT', name: 'B.Tech Information Technology', departmentCode: 'IT', durationYears: 4 },
  { code: 'BTECH_DS', name: 'B.Tech Data Science', departmentCode: 'DS', durationYears: 4 },
] as const;

const BRANCH_SPECS = [
  { code: 'IT1', name: 'IT1', programCode: 'BTECH_IT', departmentCode: 'IT' },
  { code: 'IT2', name: 'IT2', programCode: 'BTECH_IT', departmentCode: 'IT' },
  { code: 'DS', name: 'DS', programCode: 'BTECH_DS', departmentCode: 'DS' },
] as const;

const ACADEMIC_YEAR_SPECS = [
  {
    label: '2nd Year',
    isCurrent: true,
    semesters: [
      { number: 3, name: '2nd Year - Semester 3' },
      { number: 4, name: '2nd Year - Semester 4' },
    ],
  },
  {
    label: '3rd Year',
    isCurrent: false,
    semesters: [
      { number: 5, name: '3rd Year - Semester 5' },
      { number: 6, name: '3rd Year - Semester 6' },
    ],
  },
  {
    label: '4th Year',
    isCurrent: false,
    semesters: [
      { number: 7, name: '4th Year - Semester 7' },
      { number: 8, name: '4th Year - Semester 8' },
    ],
  },
] as const;

const COORDINATOR_SEED_ACCOUNTS: Array<{
  email: string;
  fullName: string;
  yearLabel: '2nd Year' | '3rd Year' | '4th Year';
  branchCode: 'IT1' | 'IT2' | 'DS';
  departmentCode: 'IT' | 'DS';
}> = [
  // 2nd Year (3 Coordinators: IT1, IT2, DS)
  {
    email: 'coordinator.2nd.it1@college.edu',
    fullName: 'Prof. Vikram Menon (2nd Year IT1)',
    yearLabel: '2nd Year',
    branchCode: 'IT1',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.2nd.it2@college.edu',
    fullName: 'Prof. Ananya Nair (2nd Year IT2)',
    yearLabel: '2nd Year',
    branchCode: 'IT2',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.2nd.ds@college.edu',
    fullName: 'Prof. Neha Deshmukh (2nd Year DS)',
    yearLabel: '2nd Year',
    branchCode: 'DS',
    departmentCode: 'DS',
  },
  // 3rd Year (3 Coordinators: IT1, IT2, DS)
  {
    email: 'coordinator.3rd.it1@college.edu',
    fullName: 'Dr. Karthik Iyer (3rd Year IT1)',
    yearLabel: '3rd Year',
    branchCode: 'IT1',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.3rd.it2@college.edu',
    fullName: 'Prof. Suresh Patel (3rd Year IT2)',
    yearLabel: '3rd Year',
    branchCode: 'IT2',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.3rd.ds@college.edu',
    fullName: 'Dr. Rajesh Kulkarni (3rd Year DS)',
    yearLabel: '3rd Year',
    branchCode: 'DS',
    departmentCode: 'DS',
  },
  // 4th Year (3 Coordinators: IT1, IT2, DS)
  {
    email: 'coordinator.4th.it1@college.edu',
    fullName: 'Dr. Meera Joshi (4th Year IT1)',
    yearLabel: '4th Year',
    branchCode: 'IT1',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.4th.it2@college.edu',
    fullName: 'Prof. Arvind Verma (4th Year IT2)',
    yearLabel: '4th Year',
    branchCode: 'IT2',
    departmentCode: 'IT',
  },
  {
    email: 'coordinator.4th.ds@college.edu',
    fullName: 'Dr. Priya Chatterjee (4th Year DS)',
    yearLabel: '4th Year',
    branchCode: 'DS',
    departmentCode: 'DS',
  },
];

const ROLE_USERS: Array<{
  role: RoleCode;
  email: string;
  fullName: string;
  roleTitle: string;
  roleDescription: string;
}> = [
  {
    role: RoleCode.ADMIN,
    email: 'admin@college.edu',
    fullName: 'Dr. Rameshwar Prasad (Admin)',
    roleTitle: 'Administrator',
    roleDescription:
      'Institution-wide governance, coordinator & user creation, academic structure, reporting, and audit oversight',
  },
  ...COORDINATOR_SEED_ACCOUNTS.map((coord) => ({
    role: RoleCode.DEPARTMENT_COORDINATOR,
    email: coord.email,
    fullName: coord.fullName,
    roleTitle: 'Department Coordinator',
    roleDescription:
      'Scoped class coordinator managing assigned students, achievement verification, and scoped reports',
  })),
  {
    role: RoleCode.STUDENT,
    email: 'student@college.edu',
    fullName: 'Aarav Sharma',
    roleTitle: 'Student',
    roleDescription: 'Self-service achievement submission, certificate upload, and tracking',
  },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development demo seed in NODE_ENV=production.');
  }

  const demoPassword = process.env.DEMO_SEED_PASSWORD;
  if (!demoPassword || demoPassword.length < 8) {
    throw new Error(
      'Set DEMO_SEED_PASSWORD (min 8 chars, strong password) in environment before running db:seed:demo.',
    );
  }

  let customPasswords: Record<string, string> = {};
  const rawCustomPasswords = process.env.DEMO_COORDINATOR_PASSWORDS_JSON?.trim();
  if (rawCustomPasswords) {
    const parsed = JSON.parse(rawCustomPasswords) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(
        'DEMO_COORDINATOR_PASSWORDS_JSON must be a JSON object mapping email to password.',
      );
    }
    customPasswords = parsed as Record<string, string>;
  }

  const defaultPasswordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });
  const hashForEmail = async (email: string): Promise<string> => {
    const override = customPasswords[email];
    if (!override) return defaultPasswordHash;
    if (override.length < 8) {
      throw new Error(`Password override for ${email} must be at least 8 characters.`);
    }
    return argon2.hash(override, { type: argon2.argon2id });
  };

  const roleMap = new Map<RoleCode, string>();
  for (const item of ROLE_USERS) {
    const role = await prisma.role.upsert({
      where: { code: item.role },
      update: { name: item.roleTitle, description: item.roleDescription },
      create: {
        code: item.role,
        name: item.roleTitle,
        description: item.roleDescription,
        isSystem: true,
      },
    });
    roleMap.set(item.role, role.id);
  }

  const institution = await prisma.institution.upsert({
    where: { code: 'DEFAULT_COLLEGE' },
    update: { name: 'CampusCore Institute of Technology', isActive: true },
    create: {
      code: 'DEFAULT_COLLEGE',
      name: 'CampusCore Institute of Technology',
      domain: 'college.edu',
      isActive: true,
    },
  });

  const campus = await prisma.campus.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'MAIN' },
    },
    update: { name: 'Main Campus', isActive: true },
    create: {
      institutionId: institution.id,
      code: 'MAIN',
      name: 'Main Campus',
      address: 'Academic Block, Central Campus',
      isActive: true,
    },
  });

  const userMap = new Map<string, string>();
  for (const item of ROLE_USERS) {
    const userHash = await hashForEmail(item.email);
    const user = await prisma.user.upsert({
      where: {
        institutionId_email: { institutionId: institution.id, email: item.email },
      },
      update: {
        fullName: item.fullName,
        passwordHash: userHash,
        isActive: true,
        deletedAt: null,
      },
      create: {
        institutionId: institution.id,
        email: item.email,
        fullName: item.fullName,
        passwordHash: userHash,
        isActive: true,
      },
    });
    userMap.set(item.email, user.id);

    const roleId = roleMap.get(item.role)!;
    await prisma.userRole.upsert({
      where: {
        userId_roleId: { userId: user.id, roleId },
      },
      update: {},
      create: {
        userId: user.id,
        roleId,
      },
    });
  }

  const primaryCoordinatorId = userMap.get('coordinator.2nd.it1@college.edu')!;
  const itHeadId = userMap.get('coordinator.2nd.it1@college.edu')!;
  const dsHeadId = userMap.get('coordinator.2nd.ds@college.edu')!;
  const studentUserId = userMap.get('student@college.edu')!;

  // 1. Departments: IT (for IT1 & IT2) and DS (for DS)
  const departmentMap = new Map<string, string>();
  for (const deptSpec of DEPARTMENT_SPECS) {
    const hodUserId = deptSpec.code === 'IT' ? itHeadId : dsHeadId;
    const dept = await prisma.department.upsert({
      where: {
        institutionId_code: { institutionId: institution.id, code: deptSpec.code },
      },
      update: { name: deptSpec.name, hodUserId, isActive: true, deletedAt: null },
      create: {
        institutionId: institution.id,
        campusId: campus.id,
        code: deptSpec.code,
        name: deptSpec.name,
        hodUserId,
        isActive: true,
      },
    });
    departmentMap.set(deptSpec.code, dept.id);
  }

  // 2. Programs
  const programMap = new Map<string, string>();
  for (const progSpec of PROGRAM_SPECS) {
    const departmentId = departmentMap.get(progSpec.departmentCode)!;
    const prog = await prisma.program.upsert({
      where: {
        institutionId_code: { institutionId: institution.id, code: progSpec.code },
      },
      update: {
        name: progSpec.name,
        departmentId,
        durationYears: progSpec.durationYears,
        isActive: true,
        deletedAt: null,
      },
      create: {
        institutionId: institution.id,
        departmentId,
        code: progSpec.code,
        name: progSpec.name,
        durationYears: progSpec.durationYears,
        isActive: true,
      },
    });
    programMap.set(progSpec.code, prog.id);
  }

  // 3. Only 3 Branches: IT1, IT2, DS
  const branchMap = new Map<string, string>();
  for (const branchSpec of BRANCH_SPECS) {
    const programId = programMap.get(branchSpec.programCode)!;
    const branch = await prisma.branch.upsert({
      where: {
        institutionId_code: { institutionId: institution.id, code: branchSpec.code },
      },
      update: { name: branchSpec.name, programId, isActive: true, deletedAt: null },
      create: {
        institutionId: institution.id,
        programId,
        code: branchSpec.code,
        name: branchSpec.name,
        isActive: true,
      },
    });
    branchMap.set(branchSpec.code, branch.id);
  }

  // 4. Only 3 Academic Years (2nd Year, 3rd Year, 4th Year) + 2 Semesters per Year (Sem 3-8)
  const yearMap = new Map<string, string>();
  const semesterByNumberMap = new Map<number, string>();
  for (const yearSpec of ACADEMIC_YEAR_SPECS) {
    const academicYear = await prisma.academicYear.upsert({
      where: {
        institutionId_label: { institutionId: institution.id, label: yearSpec.label },
      },
      update: {
        isCurrent: yearSpec.isCurrent,
        isActive: true,
        deletedAt: null,
      },
      create: {
        institutionId: institution.id,
        label: yearSpec.label,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2027-06-30T00:00:00.000Z'),
        isCurrent: yearSpec.isCurrent,
        isActive: true,
      },
    });
    yearMap.set(yearSpec.label, academicYear.id);

    for (const semSpec of yearSpec.semesters) {
      const isEvenSem = semSpec.number % 2 === 0;
      const semester = await prisma.semester.upsert({
        where: {
          institutionId_academicYearId_number: {
            institutionId: institution.id,
            academicYearId: academicYear.id,
            number: semSpec.number,
          },
        },
        update: {
          name: semSpec.name,
          status: SemesterStatus.ACTIVE,
          allowLateSubmissions: true,
          submissionDeadline: new Date(isEvenSem ? '2027-05-25T23:59:59.000Z' : '2026-12-28T23:59:59.000Z'),
          lateSubmissionUntil: new Date(isEvenSem ? '2027-05-31T23:59:59.000Z' : '2026-12-31T23:59:59.000Z'),
          deletedAt: null,
        },
        create: {
          institutionId: institution.id,
          academicYearId: academicYear.id,
          number: semSpec.number,
          name: semSpec.name,
          startDate: new Date(isEvenSem ? '2027-01-01T00:00:00.000Z' : '2026-08-01T00:00:00.000Z'),
          endDate: new Date(isEvenSem ? '2027-06-30T00:00:00.000Z' : '2026-12-31T00:00:00.000Z'),
          submissionDeadline: new Date(isEvenSem ? '2027-05-25T23:59:59.000Z' : '2026-12-28T23:59:59.000Z'),
          allowLateSubmissions: true,
          lateSubmissionUntil: new Date(isEvenSem ? '2027-05-31T23:59:59.000Z' : '2026-12-31T23:59:59.000Z'),
          status: SemesterStatus.ACTIVE,
        },
      });
      semesterByNumberMap.set(semSpec.number, semester.id);
    }
  }

  // 5. Sections for every Year x Branch (3 years x 3 branches = 9 sections)
  const sectionMap = new Map<string, string>();
  for (const yearSpec of ACADEMIC_YEAR_SPECS) {
    const academicYearId = yearMap.get(yearSpec.label)!;
    for (const branchSpec of BRANCH_SPECS) {
      const branchId = branchMap.get(branchSpec.code)!;
      const section = await prisma.section.upsert({
        where: {
          institutionId_branchId_academicYearId_name: {
            institutionId: institution.id,
            branchId,
            academicYearId,
            name: 'A',
          },
        },
        update: { capacity: 60, isActive: true, deletedAt: null },
        create: {
          institutionId: institution.id,
          branchId,
          academicYearId,
          name: 'A',
          capacity: 60,
          isActive: true,
        },
      });
      sectionMap.set(`${yearSpec.label}:${branchSpec.code}`, section.id);
    }
  }

  // 6. Coordinator assignments: 3 in 2nd Year, 3 in 3rd Year, 3 in 4th Year (IT1, IT2, DS)
  for (const coord of COORDINATOR_SEED_ACCOUNTS) {
    const coordinatorUserId = userMap.get(coord.email)!;
    const departmentId = departmentMap.get(coord.departmentCode)!;
    const branchId = branchMap.get(coord.branchCode)!;
    const academicYearId = yearMap.get(coord.yearLabel)!;
    const sectionId = sectionMap.get(`${coord.yearLabel}:${coord.branchCode}`)!;

    const existing = await prisma.coordinatorAssignment.findFirst({
      where: {
        institutionId: institution.id,
        coordinatorUserId,
        departmentId,
        branchId,
        academicYearId,
        sectionId,
        deletedAt: null,
      },
    });
    if (!existing) {
      await prisma.coordinatorAssignment.create({
        data: {
          institutionId: institution.id,
          coordinatorUserId,
          departmentId,
          branchId,
          academicYearId,
          sectionId,
          assignedBy: primaryCoordinatorId,
          isActive: true,
        },
      });
    }
  }

  // 7. Student profile & enrollment pinned to 2nd Year - IT1 - Section A - Semester 3
  const defaultYearId = yearMap.get('2nd Year')!;
  const defaultBranchId = branchMap.get('IT1')!;
  const defaultSectionId = sectionMap.get('2nd Year:IT1')!;
  const defaultSemesterId = semesterByNumberMap.get(3)!;

  const studentProfile = await prisma.studentProfile.upsert({
    where: { userId: studentUserId },
    update: {
      enrollmentNumber: '2026IT1001',
      rollNumber: 'IT1-01',
      status: StudentStatus.ACTIVE,
      deletedAt: null,
    },
    create: {
      institutionId: institution.id,
      userId: studentUserId,
      enrollmentNumber: '2026IT1001',
      rollNumber: 'IT1-01',
      admissionYear: 2026,
      status: StudentStatus.ACTIVE,
    },
  });

  // Remove any obsolete demo enrollments pointing outside 2nd/3rd/4th Year or outside IT1/IT2/DS
  const validYearIds = [...yearMap.values()];
  const validBranchIds = [...branchMap.values()];
  const validSemesterIds = [...semesterByNumberMap.values()];

  const currentEnrollment = await prisma.studentEnrollment.upsert({
    where: {
      studentId_semesterId: {
        studentId: studentProfile.id,
        semesterId: defaultSemesterId,
      },
    },
    update: {
      branchId: defaultBranchId,
      academicYearId: defaultYearId,
      sectionId: defaultSectionId,
      status: EnrollmentStatus.ACTIVE,
    },
    create: {
      studentId: studentProfile.id,
      branchId: defaultBranchId,
      academicYearId: defaultYearId,
      sectionId: defaultSectionId,
      semesterId: defaultSemesterId,
      status: EnrollmentStatus.ACTIVE,
    },
  });

  // Reassign any existing demo submissions for this student to the valid 2nd Year IT1 semester/enrollment
  await prisma.achievementSubmission.updateMany({
    where: {
      institutionId: institution.id,
      studentId: studentProfile.id,
      semesterId: { notIn: validSemesterIds },
    },
    data: {
      enrollmentId: currentEnrollment.id,
      semesterId: defaultSemesterId,
    },
  });

  // Clean up obsolete demo structure (old CSE/ECE/AIML/MECH/CIVIL/EEE/MCA branches, depts, 2026-2027 year, old demo coordinators)
  const validCoordEmails = COORDINATOR_SEED_ACCOUNTS.map((c) => c.email);
  const validSectionIds = [...sectionMap.values()];
  const validProgramIds = [...programMap.values()];
  const validDeptIds = [...departmentMap.values()];

  await prisma.coordinatorAssignment.deleteMany({
    where: {
      institutionId: institution.id,
      OR: [
        { branchId: { notIn: validBranchIds } },
        { academicYearId: { notIn: validYearIds } },
        { departmentId: { notIn: validDeptIds } },
        { coordinator: { email: { notIn: validCoordEmails } } },
      ],
    },
  });

  await prisma.studentEnrollment.deleteMany({
    where: {
      student: { institutionId: institution.id },
      OR: [
        { branchId: { notIn: validBranchIds } },
        { academicYearId: { notIn: validYearIds } },
        { semesterId: { notIn: validSemesterIds } },
      ],
    },
  });

  await prisma.section.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validSectionIds } },
  });
  await prisma.semester.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validSemesterIds } },
  });
  await prisma.academicYear.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validYearIds } },
  });
  await prisma.branch.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validBranchIds } },
  });
  await prisma.program.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validProgramIds } },
  });
  await prisma.department.deleteMany({
    where: { institutionId: institution.id, id: { notIn: validDeptIds } },
  });

  const keepEmails = ['admin@college.edu', ...validCoordEmails, 'student@college.edu'];
  const obsoleteUsers = await prisma.user.findMany({
    where: { institutionId: institution.id, email: { notIn: keepEmails } },
    select: { id: true },
  });
  const obsoleteUserIds = obsoleteUsers.map((u) => u.id);
  if (obsoleteUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: { institutionId: institution.id, actorId: { in: obsoleteUserIds } },
    });
    await prisma.user.deleteMany({
      where: { institutionId: institution.id, id: { in: obsoleteUserIds } },
    });
  }

  // 8. Achievement Categories & Sample Submission
  const hackCategory = await prisma.achievementCategory.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'HACKATHON' },
    },
    update: { name: 'Technical Hackathon', requiresCertificate: true, maxPoints: 25, isActive: true },
    create: {
      institutionId: institution.id,
      code: 'HACKATHON',
      name: 'Technical Hackathon',
      description: 'Inter-college and national hackathon participation and awards',
      requiresCertificate: true,
      maxPoints: 25,
      isActive: true,
    },
  });

  await prisma.achievementCategory.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'WORKSHOP' },
    },
    update: {
      name: 'Technical Workshop / Seminar',
      requiresCertificate: false,
      maxPoints: 10,
      isActive: true,
    },
    create: {
      institutionId: institution.id,
      code: 'WORKSHOP',
      name: 'Technical Workshop / Seminar',
      description: 'Technical workshops, seminars, and hands-on bootcamps (certificate optional)',
      requiresCertificate: false,
      maxPoints: 10,
      isActive: true,
    },
  });

  const existingSampleSub = await prisma.achievementSubmission.findFirst({
    where: {
      institutionId: institution.id,
      studentId: studentProfile.id,
      eventName: 'Smart India Hackathon 2026',
      deletedAt: null,
    },
  });
  if (!existingSampleSub) {
    const sub = await prisma.achievementSubmission.create({
      data: {
        institutionId: institution.id,
        studentId: studentProfile.id,
        enrollmentId: currentEnrollment.id,
        semesterId: defaultSemesterId,
        categoryId: hackCategory.id,
        eventName: 'Smart India Hackathon 2026',
        organizerName: 'AICTE Innovation Cell',
        level: AchievementLevel.NATIONAL,
        achievementDate: new Date('2026-10-12T00:00:00.000Z'),
        positionOrAward: 'Finalist',
        description: 'Sample seeded achievement submission for testing review workflows.',
        status: SubmissionStatus.SUBMITTED,
        submittedAt: new Date(),
      },
    });
    await prisma.achievementStatusHistory.create({
      data: {
        submissionId: sub.id,
        previousStatus: SubmissionStatus.DRAFT,
        newStatus: SubmissionStatus.SUBMITTED,
        changedBy: studentUserId,
        reason: 'Sample demo submission seeded for verification',
      },
    });
  }

  console.log(
    `Seeded institution ${institution.code} (${BRANCH_SPECS.length} branches across ${ACADEMIC_YEAR_SPECS.length} years, ${COORDINATOR_SEED_ACCOUNTS.length} coordinators, 1 student) successfully.`,
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('Demo seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
