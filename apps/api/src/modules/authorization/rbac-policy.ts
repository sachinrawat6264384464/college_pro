import { RoleCode } from '@cms/shared';

export enum PermissionCode {
  INSTITUTION_MANAGE = 'institution:manage',
  INSTITUTION_READ = 'institution:read',
  USERS_MANAGE = 'users:manage',
  USERS_READ = 'users:read',
  ACADEMIC_MANAGE = 'academic:manage',
  ACADEMIC_READ = 'academic:read',
  COORDINATORS_MANAGE = 'coordinators:manage',
  COORDINATORS_READ = 'coordinators:read',
  STUDENTS_MANAGE = 'students:manage',
  STUDENTS_READ = 'students:read',
  STUDENTS_SELF_UPDATE = 'students:self_update',
  FACULTY_MANAGE = 'faculty:manage',
  FACULTY_READ = 'faculty:read',
  ACHIEVEMENTS_SUBMIT = 'achievements:submit',
  ACHIEVEMENTS_READ = 'achievements:read',
  SUBMISSIONS_REVIEW = 'submissions:review',
  SUBMISSIONS_OVERRIDE = 'submissions:override',
  CERTIFICATES_UPLOAD = 'certificates:upload',
  CERTIFICATES_READ = 'certificates:read',
  ANNOUNCEMENTS_MANAGE = 'announcements:manage',
  ANNOUNCEMENTS_READ = 'announcements:read',
  REPORTS_READ = 'reports:read',
  REPORTS_EXPORT = 'reports:export',
  AUDIT_READ = 'audit:read',
}

export const ROLE_PERMISSIONS_MAP: Readonly<Record<RoleCode, ReadonlySet<PermissionCode>>> = {
  [RoleCode.SUPER_ADMIN]: new Set<PermissionCode>([
    PermissionCode.INSTITUTION_MANAGE,
    PermissionCode.INSTITUTION_READ,
    PermissionCode.USERS_MANAGE,
    PermissionCode.USERS_READ,
    PermissionCode.ACADEMIC_MANAGE,
    PermissionCode.ACADEMIC_READ,
    PermissionCode.COORDINATORS_MANAGE,
    PermissionCode.COORDINATORS_READ,
    PermissionCode.STUDENTS_MANAGE,
    PermissionCode.STUDENTS_READ,
    PermissionCode.FACULTY_MANAGE,
    PermissionCode.FACULTY_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.SUBMISSIONS_OVERRIDE,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_MANAGE,
    PermissionCode.ANNOUNCEMENTS_READ,
    PermissionCode.REPORTS_READ,
    PermissionCode.REPORTS_EXPORT,
    PermissionCode.AUDIT_READ,
  ]),
  [RoleCode.COLLEGE_ADMIN]: new Set<PermissionCode>([
    PermissionCode.INSTITUTION_READ,
    PermissionCode.USERS_MANAGE,
    PermissionCode.USERS_READ,
    PermissionCode.ACADEMIC_MANAGE,
    PermissionCode.ACADEMIC_READ,
    PermissionCode.COORDINATORS_MANAGE,
    PermissionCode.COORDINATORS_READ,
    PermissionCode.STUDENTS_MANAGE,
    PermissionCode.STUDENTS_READ,
    PermissionCode.FACULTY_MANAGE,
    PermissionCode.FACULTY_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.SUBMISSIONS_OVERRIDE,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_MANAGE,
    PermissionCode.ANNOUNCEMENTS_READ,
    PermissionCode.REPORTS_READ,
    PermissionCode.REPORTS_EXPORT,
    PermissionCode.AUDIT_READ,
  ]),
  [RoleCode.HOD]: new Set<PermissionCode>([
    PermissionCode.ACADEMIC_READ,
    PermissionCode.COORDINATORS_READ,
    PermissionCode.STUDENTS_READ,
    PermissionCode.FACULTY_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_MANAGE,
    PermissionCode.ANNOUNCEMENTS_READ,
    PermissionCode.REPORTS_READ,
    PermissionCode.REPORTS_EXPORT,
  ]),
  [RoleCode.DEPARTMENT_COORDINATOR]: new Set<PermissionCode>([
    PermissionCode.ACADEMIC_READ,
    PermissionCode.COORDINATORS_READ,
    PermissionCode.STUDENTS_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.SUBMISSIONS_REVIEW,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_READ,
    PermissionCode.REPORTS_READ,
    PermissionCode.REPORTS_EXPORT,
  ]),
  [RoleCode.FACULTY]: new Set<PermissionCode>([
    PermissionCode.ACADEMIC_READ,
    PermissionCode.STUDENTS_READ,
    PermissionCode.FACULTY_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.ANNOUNCEMENTS_READ,
  ]),
  [RoleCode.STUDENT]: new Set<PermissionCode>([
    PermissionCode.ACADEMIC_READ,
    PermissionCode.STUDENTS_READ,
    PermissionCode.STUDENTS_SELF_UPDATE,
    PermissionCode.ACHIEVEMENTS_SUBMIT,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.CERTIFICATES_UPLOAD,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_READ,
  ]),
  [RoleCode.AUDITOR]: new Set<PermissionCode>([
    PermissionCode.INSTITUTION_READ,
    PermissionCode.USERS_READ,
    PermissionCode.ACADEMIC_READ,
    PermissionCode.COORDINATORS_READ,
    PermissionCode.STUDENTS_READ,
    PermissionCode.FACULTY_READ,
    PermissionCode.ACHIEVEMENTS_READ,
    PermissionCode.CERTIFICATES_READ,
    PermissionCode.ANNOUNCEMENTS_READ,
    PermissionCode.REPORTS_READ,
    PermissionCode.AUDIT_READ,
  ]),
};

export function getPermissionsForRoles(roles: readonly RoleCode[]): Set<string> {
  const granted = new Set<string>();
  for (const role of roles) {
    const perms = ROLE_PERMISSIONS_MAP[role];
    if (!perms) {
      continue;
    }
    for (const perm of perms) {
      granted.add(perm);
    }
  }
  return granted;
}
