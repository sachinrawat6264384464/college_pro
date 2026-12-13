import type { RoleCode } from '@cms/shared';

export interface CoordinatorScopeRule {
  assignmentId: string;
  departmentId: string;
  branchId: string | null;
  academicYearId: string | null;
  sectionId: string | null;
}

export interface ResolvedAccessScope {
  userId: string;
  institutionId: string;
  roles: RoleCode[];
  isGlobalRead: boolean;
  isGlobalWrite: boolean;
  hodDepartmentIds: string[];
  coordinatorAssignments: CoordinatorScopeRule[];
  facultyDepartmentIds: string[];
  studentProfileId: string | null;
}

export type ScopeAccessType = 'READ' | 'WRITE';

export interface ScopeTargetHints {
  departmentId?: string;
  programId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  studentId?: string;
  userId?: string;
  submissionId?: string;
  certificateId?: string;
}

export interface ScopeParamMapping {
  departmentId?: string;
  programId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  studentId?: string;
  userId?: string;
  submissionId?: string;
  certificateId?: string;
}

export interface ScopeCheckOptions {
  accessType?: ScopeAccessType;
  allowSelfStudent?: boolean;
  selfOnlyRoute?: boolean;
  allowNarrowedParentList?: boolean;
  allowFacultyRead?: boolean;
  allowHodRead?: boolean;
  allowCoordinatorRead?: boolean;
  allowCoordinatorWrite?: boolean;
  allowAuditorRead?: boolean;
  paramMap?: ScopeParamMapping;
}
