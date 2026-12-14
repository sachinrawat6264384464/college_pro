import { RoleCode } from '@cms/shared';
import type { LucideIcon } from 'lucide-react';
import {
  Award,
  Bell,
  Building2,
  CalendarRange,
  CheckSquare,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  ShieldCheck,
  UserCog,
  UserCircle2,
  Users,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  allowedRoles: readonly RoleCode[];
}

export interface NavSection {
  id: string;
  label: string;
  items: readonly NavItem[];
}

const ALL_ROLES: readonly RoleCode[] = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
  RoleCode.FACULTY,
  RoleCode.STUDENT,
  RoleCode.AUDITOR,
];

export const NAVIGATION_SECTIONS: readonly NavSection[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        href: '/dashboard',
        icon: LayoutDashboard,
        allowedRoles: ALL_ROLES,
      },
    ],
  },
  {
    id: 'administration',
    label: 'Academic & Records',
    items: [
      {
        id: 'users',
        label: 'User Directory',
        href: '/users',
        icon: Users,
        allowedRoles: [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR],
      },
      {
        id: 'departments',
        label: 'Departments',
        href: '/departments',
        icon: Building2,
        allowedRoles: [
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.AUDITOR,
        ],
      },
      {
        id: 'academic',
        label: 'Academic Structure',
        href: '/academic',
        icon: CalendarRange,
        allowedRoles: ALL_ROLES,
      },
      {
        id: 'coordinators',
        label: 'Coordinators',
        href: '/coordinators',
        icon: UserCog,
        allowedRoles: [
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.DEPARTMENT_COORDINATOR,
          RoleCode.AUDITOR,
        ],
      },
      {
        id: 'students',
        label: 'Students',
        href: '/students',
        icon: GraduationCap,
        allowedRoles: [
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.DEPARTMENT_COORDINATOR,
          RoleCode.FACULTY,
          RoleCode.AUDITOR,
        ],
      },
    ],
  },
  {
    id: 'achievements',
    label: 'Achievements & Verification',
    items: [
      {
        id: 'my-submissions',
        label: 'My Achievements',
        href: '/submissions',
        icon: Award,
        allowedRoles: [RoleCode.STUDENT],
      },
      {
        id: 'all-submissions',
        label: 'Submissions',
        href: '/submissions/directory',
        icon: FileCheck2,
        allowedRoles: [
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.DEPARTMENT_COORDINATOR,
          RoleCode.FACULTY,
          RoleCode.AUDITOR,
        ],
      },
      {
        id: 'reviews',
        label: 'Review Queue',
        href: '/reviews',
        icon: CheckSquare,
        allowedRoles: [
          RoleCode.DEPARTMENT_COORDINATOR,
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.AUDITOR,
        ],
      },
      {
        id: 'reports',
        label: 'Reports & Exports',
        href: '/reports',
        icon: FileSpreadsheet,
        allowedRoles: [
          RoleCode.SUPER_ADMIN,
          RoleCode.COLLEGE_ADMIN,
          RoleCode.HOD,
          RoleCode.DEPARTMENT_COORDINATOR,
          RoleCode.AUDITOR,
        ],
      },
    ],
  },
  {
    id: 'governance',
    label: 'Communications & Audit',
    items: [
      {
        id: 'announcements',
        label: 'Announcements',
        href: '/announcements',
        icon: Megaphone,
        allowedRoles: ALL_ROLES,
      },
      {
        id: 'notifications',
        label: 'Notifications',
        href: '/notifications',
        icon: Bell,
        allowedRoles: ALL_ROLES,
      },
      {
        id: 'audit',
        label: 'Audit & Security',
        href: '/audit',
        icon: ShieldCheck,
        allowedRoles: [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR],
      },
      {
        id: 'profile',
        label: 'Profile & Settings',
        href: '/profile',
        icon: UserCircle2,
        allowedRoles: ALL_ROLES,
      },
    ],
  },
];

export function filterNavigationForRoles(roles: readonly RoleCode[]): NavSection[] {
  if (roles.length === 0) {
    return [];
  }
  const roleSet = new Set<RoleCode>(roles);

  return NAVIGATION_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.allowedRoles.some((role) => roleSet.has(role))),
  })).filter((section) => section.items.length > 0);
}

const ROLE_LABELS: Record<RoleCode, string> = {
  [RoleCode.SUPER_ADMIN]: 'Super Admin',
  [RoleCode.COLLEGE_ADMIN]: 'College Admin',
  [RoleCode.HOD]: 'Head of Department',
  [RoleCode.DEPARTMENT_COORDINATOR]: 'Department Coordinator',
  [RoleCode.FACULTY]: 'Faculty',
  [RoleCode.STUDENT]: 'Student',
  [RoleCode.AUDITOR]: 'Auditor',
};

export function formatRoleLabel(role: RoleCode): string {
  return ROLE_LABELS[role] ?? role;
}
