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

export enum NotificationType {
  ACHIEVEMENT_SUBMITTED = 'ACHIEVEMENT_SUBMITTED',
  ACHIEVEMENT_UNDER_REVIEW = 'ACHIEVEMENT_UNDER_REVIEW',
  ACHIEVEMENT_APPROVED = 'ACHIEVEMENT_APPROVED',
  ACHIEVEMENT_REJECTED = 'ACHIEVEMENT_REJECTED',
  ACHIEVEMENT_CHANGES_REQUESTED = 'ACHIEVEMENT_CHANGES_REQUESTED',
  ACHIEVEMENT_RESUBMITTED = 'ACHIEVEMENT_RESUBMITTED',
  CERTIFICATE_UPLOADED = 'CERTIFICATE_UPLOADED',
  CERTIFICATE_REPLACED = 'CERTIFICATE_REPLACED',
  ANNOUNCEMENT_PUBLISHED = 'ANNOUNCEMENT_PUBLISHED',
  DEADLINE_REMINDER = 'DEADLINE_REMINDER',
  SYSTEM = 'SYSTEM',
}

export enum NotificationPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
}

export enum NotificationDeliveryStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export enum AnnouncementStatus {
  DRAFT = 'DRAFT',
  SCHEDULED = 'SCHEDULED',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export enum ReportFormat {
  XLSX = 'XLSX',
  CSV = 'CSV',
  PDF = 'PDF',
}

export enum ReportJobStatus {
  QUEUED = 'QUEUED',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum ReportType {
  DEPARTMENTS = 'DEPARTMENTS',
  STUDENTS = 'STUDENTS',
  SEMESTERS = 'SEMESTERS',
  SECTIONS = 'SECTIONS',
  CATEGORIES = 'CATEGORIES',
  PENDING_SUBMISSIONS = 'PENDING_SUBMISSIONS',
  APPROVALS = 'APPROVALS',
  COORDINATOR_ACTIVITY = 'COORDINATOR_ACTIVITY',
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
