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

const COORDINATOR_SEED_ACCOUNTS: Array<{
  email: string;
  fullName: string;
  departmentCode: string;
  departmentName: string;
}> = [
  {
    email: 'coordinator.cse@college.edu',
    fullName: 'Prof. Vikram Menon',
    departmentCode: 'CSE',
    departmentName: 'Computer Science & Engineering',
  },
  {
    email: 'coordinator.it@college.edu',
    fullName: 'Prof. Ananya Nair',
    departmentCode: 'IT',
    departmentName: 'Information Technology',
  },
  {
    email: 'coordinator.ece@college.edu',
    fullName: 'Dr. Rajesh Kulkarni',
    departmentCode: 'ECE',
    departmentName: 'Electronics & Communication Engineering',
  },
  {
    email: 'coordinator.ds@college.edu',
    fullName: 'Prof. Neha Deshmukh',
    departmentCode: 'DS',
    departmentName: 'Data Science & Analytics',
  },
  {
    email: 'coordinator.ai@college.edu',
    fullName: 'Dr. Karthik Iyer',
    departmentCode: 'AIML',
    departmentName: 'Artificial Intelligence & Machine Learning',
  },
  {
    email: 'coordinator.mech@college.edu',
    fullName: 'Prof. Suresh Patel',
    departmentCode: 'MECH',
    departmentName: 'Mechanical Engineering',
  },
  {
    email: 'coordinator.civil@college.edu',
    fullName: 'Dr. Meera Joshi',
    departmentCode: 'CIVIL',
    departmentName: 'Civil Engineering',
  },
  {
    email: 'coordinator.eee@college.edu',
    fullName: 'Prof. Arvind Verma',
    departmentCode: 'EEE',
    departmentName: 'Electrical & Electronics Engineering',
  },
  {
    email: 'coordinator.mca@college.edu',
    fullName: 'Dr. Priya Chatterjee',
    departmentCode: 'MCA',
    departmentName: 'Master of Computer Applications',
  },
];

const ROLE_USERS: Array<{
  role: RoleCode;
  email: string;
  fullName: string;
  roleTitle: string;
  roleDescription: string;
}> = [
  ...COORDINATOR_SEED_ACCOUNTS.map((coord) => ({
    role: RoleCode.DEPARTMENT_COORDINATOR,
    email: coord.email,
    fullName: coord.fullName,
    roleTitle: 'Department Coordinator',
    roleDescription:
      'Full institutional management, user & department administration, student review, reporting, and audit oversight',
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
      throw new Error('DEMO_COORDINATOR_PASSWORDS_JSON must be a JSON object mapping email to password.');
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

  const coordinatorUserId = userMap.get('coordinator.cse@college.edu')!;
  const studentUserId = userMap.get('student@college.edu')!;

  const departmentMap = new Map<string, { id: string }>();
  for (const coord of COORDINATOR_SEED_ACCOUNTS) {
    const coordId = userMap.get(coord.email)!;
    const dept = await prisma.department.upsert({
      where: {
        institutionId_code: { institutionId: institution.id, code: coord.departmentCode },
      },
      update: { name: coord.departmentName, hodUserId: coordId, isActive: true },
      create: {
        institutionId: institution.id,
        campusId: campus.id,
        code: coord.departmentCode,
        name: coord.departmentName,
        hodUserId: coordId,
        isActive: true,
      },
    });
    departmentMap.set(coord.departmentCode, { id: dept.id });
  }

  const cseDept = departmentMap.get('CSE')!;

  const btechProg = await prisma.program.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'BTECH' },
    },
    update: { name: 'Bachelor of Technology', departmentId: cseDept.id, isActive: true },
    create: {
      institutionId: institution.id,
      departmentId: cseDept.id,
      code: 'BTECH',
      name: 'Bachelor of Technology',
      durationYears: 4,
      isActive: true,
    },
  });

  const cseBranch = await prisma.branch.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'CSE' },
    },
    update: { name: 'B.Tech CSE', programId: btechProg.id, isActive: true },
    create: {
      institutionId: institution.id,
      programId: btechProg.id,
      code: 'CSE',
      name: 'B.Tech CSE',
      isActive: true,
    },
  });

  const academicYear = await prisma.academicYear.upsert({
    where: {
      institutionId_label: { institutionId: institution.id, label: '2026-2027' },
    },
    update: { isCurrent: true, isActive: true },
    create: {
      institutionId: institution.id,
      label: '2026-2027',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2027-06-30T00:00:00.000Z'),
      isCurrent: true,
      isActive: true,
    },
  });

  const sectionA = await prisma.section.upsert({
    where: {
      institutionId_branchId_academicYearId_name: {
        institutionId: institution.id,
        branchId: cseBranch.id,
        academicYearId: academicYear.id,
        name: 'A',
      },
    },
    update: { capacity: 60, isActive: true },
    create: {
      institutionId: institution.id,
      branchId: cseBranch.id,
      academicYearId: academicYear.id,
      name: 'A',
      capacity: 60,
      isActive: true,
    },
  });

  const semester1 = await prisma.semester.upsert({
    where: {
      institutionId_academicYearId_number: {
        institutionId: institution.id,
        academicYearId: academicYear.id,
        number: 1,
      },
    },
    update: {
      name: 'Odd Semester 2026',
      status: SemesterStatus.ACTIVE,
      allowLateSubmissions: true,
      submissionDeadline: new Date('2026-12-28T23:59:59.000Z'),
      lateSubmissionUntil: new Date('2026-12-31T23:59:59.000Z'),
    },
    create: {
      institutionId: institution.id,
      academicYearId: academicYear.id,
      number: 1,
      name: 'Odd Semester 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      submissionDeadline: new Date('2026-12-28T23:59:59.000Z'),
      allowLateSubmissions: true,
      lateSubmissionUntil: new Date('2026-12-31T23:59:59.000Z'),
      status: SemesterStatus.ACTIVE,
    },
  });

  const existingCoordAssignment = await prisma.coordinatorAssignment.findFirst({
    where: {
      institutionId: institution.id,
      coordinatorUserId,
      departmentId: cseDept.id,
      branchId: cseBranch.id,
      academicYearId: academicYear.id,
      sectionId: sectionA.id,
      deletedAt: null,
    },
  });
  if (!existingCoordAssignment) {
    await prisma.coordinatorAssignment.create({
      data: {
        institutionId: institution.id,
        coordinatorUserId,
        departmentId: cseDept.id,
        branchId: cseBranch.id,
        academicYearId: academicYear.id,
        sectionId: sectionA.id,
        assignedBy: coordinatorUserId,
        isActive: true,
      },
    });
  }

  for (const coord of COORDINATOR_SEED_ACCOUNTS.slice(1)) {
    const coordId = userMap.get(coord.email)!;
    const dept = departmentMap.get(coord.departmentCode)!;
    const existingDeptAssignment = await prisma.coordinatorAssignment.findFirst({
      where: {
        institutionId: institution.id,
        coordinatorUserId: coordId,
        departmentId: dept.id,
        deletedAt: null,
      },
    });
    if (!existingDeptAssignment) {
      await prisma.coordinatorAssignment.create({
        data: {
          institutionId: institution.id,
          coordinatorUserId: coordId,
          departmentId: dept.id,
          academicYearId: academicYear.id,
          assignedBy: coordinatorUserId,
          isActive: true,
        },
      });
    }
  }

  const studentProfile = await prisma.studentProfile.upsert({
    where: { userId: studentUserId },
    update: { status: StudentStatus.ACTIVE, deletedAt: null },
    create: {
      institutionId: institution.id,
      userId: studentUserId,
      enrollmentNumber: '2026CSE001',
      rollNumber: 'CSE-01',
      admissionYear: 2026,
      status: StudentStatus.ACTIVE,
    },
  });

  const enrollment = await prisma.studentEnrollment.upsert({
    where: {
      studentId_semesterId: {
        studentId: studentProfile.id,
        semesterId: semester1.id,
      },
    },
    update: {
      branchId: cseBranch.id,
      academicYearId: academicYear.id,
      sectionId: sectionA.id,
      status: EnrollmentStatus.ACTIVE,
    },
    create: {
      studentId: studentProfile.id,
      branchId: cseBranch.id,
      academicYearId: academicYear.id,
      sectionId: sectionA.id,
      semesterId: semester1.id,
      status: EnrollmentStatus.ACTIVE,
    },
  });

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
    update: { name: 'Technical Workshop / Seminar', requiresCertificate: false, maxPoints: 10, isActive: true },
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
        enrollmentId: enrollment.id,
        semesterId: semester1.id,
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

  console.log(`Seeded institution ${institution.code} and ${ROLE_USERS.length} role users successfully.`);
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
