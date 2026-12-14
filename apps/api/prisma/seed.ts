import { PrismaClient, RoleCode } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEM_ROLES: Array<{ code: RoleCode; name: string; description: string }> = [
  {
    code: RoleCode.ADMIN,
    name: 'Administrator',
    description:
      'Institution-wide governance, coordinator & user creation, academic structure, reporting, and audit oversight',
  },
  {
    code: RoleCode.DEPARTMENT_COORDINATOR,
    name: 'Department Coordinator',
    description:
      'Scoped class coordinator managing assigned students, achievement verification, and scoped reports',
  },
  {
    code: RoleCode.STUDENT,
    name: 'Student',
    description: 'Self-service achievement submission, certificate upload, and tracking',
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
