export enum RoleCode {
  SUPER_ADMIN = 'SUPER_ADMIN',
  COLLEGE_ADMIN = 'COLLEGE_ADMIN',
  HOD = 'HOD',
  DEPARTMENT_COORDINATOR = 'DEPARTMENT_COORDINATOR',
  FACULTY = 'FACULTY',
  STUDENT = 'STUDENT',
  AUDITOR = 'AUDITOR',
}

export enum StudentStatus {
  ACTIVE = 'ACTIVE',
  GRADUATED = 'GRADUATED',
  SUSPENDED = 'SUSPENDED',
  DROPPED = 'DROPPED',
  ARCHIVED = 'ARCHIVED',
}

export enum EnrollmentStatus {
  ACTIVE = 'ACTIVE',
  PROMOTED = 'PROMOTED',
  COMPLETED = 'COMPLETED',
  DETAINED = 'DETAINED',
  TRANSFERRED = 'TRANSFERRED',
  DROPPED = 'DROPPED',
  GRADUATED = 'GRADUATED',
}

export enum SemesterStatus {
  UPCOMING = 'UPCOMING',
  ACTIVE = 'ACTIVE',
  CLOSED = 'CLOSED',
  ARCHIVED = 'ARCHIVED',
}

export enum SubmissionStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CHANGES_REQUESTED = 'CHANGES_REQUESTED',
}

export enum AchievementLevel {
  COLLEGE = 'COLLEGE',
  INTER_COLLEGE = 'INTER_COLLEGE',
  STATE = 'STATE',
  NATIONAL = 'NATIONAL',
  INTERNATIONAL = 'INTERNATIONAL',
}

export enum CertificateVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  FLAGGED_DUPLICATE = 'FLAGGED_DUPLICATE',
  REJECTED = 'REJECTED',
  ARCHIVED = 'ARCHIVED',
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
}
