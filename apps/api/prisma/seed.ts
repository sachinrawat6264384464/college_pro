import { PrismaClient, RoleCode } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEM_ROLES: Array<{ code: RoleCode; name: string; description: string }> = [
  {
    code: RoleCode.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'Institution-wide system governance and administrator management',
  },
  {
    code: RoleCode.COLLEGE_ADMIN,
    name: 'College Admin',
    description: 'College operations, academic structure, users, coordinators, and audit oversight',
  },
  {
    code: RoleCode.HOD,
    name: 'Head of Department',
    description: 'Read-only monitoring of department achievements, participation, and coordinator activity',
  },
  {
    code: RoleCode.DEPARTMENT_COORDINATOR,
    name: 'Department Coordinator',
    description: 'Scope-restricted review and verification of student achievement submissions',
  },
  {
    code: RoleCode.FACULTY,
    name: 'Faculty',
    description: 'Read-only access to authorized student profiles and academic records',
  },
  {
    code: RoleCode.STUDENT,
    name: 'Student',
    description: 'Self-service achievement submission, certificate upload, and tracking',
  },
  {
    code: RoleCode.AUDITOR,
    name: 'Auditor',
    description: 'Institution-wide read-only compliance and audit review access',
  },
];

async function main(): Promise<void> {
  for (const role of SYSTEM_ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: {
        name: role.name,
        description: role.description,
      },
      create: {
        code: role.code,
        name: role.name,
        description: role.description,
        isSystem: true,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('Seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
