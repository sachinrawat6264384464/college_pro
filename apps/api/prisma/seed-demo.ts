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

const ROLE_USERS: Array<{
  role: RoleCode;
  email: string;
  fullName: string;
  roleTitle: string;
  roleDescription: string;
}> = [
  {
    role: RoleCode.SUPER_ADMIN,
    email: 'superadmin@college.edu',
    fullName: 'Dr. Arvind Mehta',
    roleTitle: 'Super Admin',
    roleDescription: 'Institution-wide system governance and administrator management',
  },
  {
    role: RoleCode.COLLEGE_ADMIN,
    email: 'admin@college.edu',
    fullName: 'Meera Nair',
    roleTitle: 'College Admin',
    roleDescription: 'College operations, academic structure, users, coordinators, and audit oversight',
  },
  {
    role: RoleCode.HOD,
    email: 'hod.cse@college.edu',
    fullName: 'Dr. Kavita Rao',
    roleTitle: 'Head of Department',
    roleDescription: 'Read-only monitoring of department achievements, participation, and coordinator activity',
  },
  {
    role: RoleCode.DEPARTMENT_COORDINATOR,
    email: 'coordinator.cse@college.edu',
    fullName: 'Prof. Vikram Menon',
    roleTitle: 'Department Coordinator',
    roleDescription: 'Scope-restricted review and verification of student achievement submissions',
  },
  {
    role: RoleCode.FACULTY,
    email: 'faculty.cse@college.edu',
    fullName: 'Prof. Sneha Joshi',
    roleTitle: 'Faculty',
    roleDescription: 'Read-only access to authorized student profiles and academic records',
  },
  {
    role: RoleCode.STUDENT,
    email: 'student@college.edu',
    fullName: 'Aarav Sharma',
    roleTitle: 'Student',
    roleDescription: 'Self-service achievement submission, certificate upload, and tracking',
  },
  {
    role: RoleCode.AUDITOR,
    email: 'auditor@college.edu',
    fullName: 'Rakesh Kapoor',
    roleTitle: 'Auditor',
    roleDescription: 'Institution-wide read-only compliance and audit review access',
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

  const passwordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });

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

  const userMap = new Map<RoleCode, string>();
  for (const item of ROLE_USERS) {
    const user = await prisma.user.upsert({
      where: {
        institutionId_email: { institutionId: institution.id, email: item.email },
      },
      update: {
        fullName: item.fullName,
        passwordHash,
        isActive: true,
        deletedAt: null,
      },
      create: {
        institutionId: institution.id,
        email: item.email,
        fullName: item.fullName,
        passwordHash,
        isActive: true,
      },
    });
    userMap.set(item.role, user.id);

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

  const hodUserId = userMap.get(RoleCode.HOD)!;
  const adminUserId = userMap.get(RoleCode.COLLEGE_ADMIN)!;
  const coordinatorUserId = userMap.get(RoleCode.DEPARTMENT_COORDINATOR)!;
  const facultyUserId = userMap.get(RoleCode.FACULTY)!;
  const studentUserId = userMap.get(RoleCode.STUDENT)!;

  const cseDept = await prisma.department.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'CSE' },
    },
    update: { name: 'Computer Science & Engineering', hodUserId, isActive: true },
    create: {
      institutionId: institution.id,
      campusId: campus.id,
      code: 'CSE',
      name: 'Computer Science & Engineering',
      hodUserId,
      isActive: true,
    },
  });

  await prisma.department.upsert({
    where: {
      institutionId_code: { institutionId: institution.id, code: 'ECE' },
    },
    update: { name: 'Electronics & Communication Engineering', isActive: true },
    create: {
      institutionId: institution.id,
      campusId: campus.id,
      code: 'ECE',
      name: 'Electronics & Communication Engineering',
      isActive: true,
    },
  });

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

  await prisma.facultyProfile.upsert({
    where: { userId: facultyUserId },
    update: { departmentId: cseDept.id, isActive: true },
    create: {
      institutionId: institution.id,
      userId: facultyUserId,
      departmentId: cseDept.id,
      employeeCode: 'FAC-CSE-001',
      designation: 'Assistant Professor',
      isActive: true,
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
        assignedBy: adminUserId,
        isActive: true,
      },
    });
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
