# API Documentation — Enterprise College Management System (`/api/v1`)

- **Base URL:** `/api/v1` (URI versioning)
- **Swagger / OpenAPI:** Enabled at `/api/docs` and `/api/docs-json` in non-production environments; **disabled by default in production (`NODE_ENV=production`)** unless explicitly enabled via `SWAGGER_ENABLED=true`.
- **Authentication:** Bearer JWT Access Token + Rotating HTTP-Only Refresh Cookie (`jwt_refresh`)
- **Correlation & Request Tracing:** Every request is assigned a correlation ID via `RequestCorrelationMiddleware`. Valid incoming `x-request-id` headers (`/^[A-Za-z0-9._-]{8,64}$/`) are preserved; otherwise a secure UUID v4 is generated. The resolved ID is returned in the `x-request-id` response header, included in structured JSON HTTP logs (`requestId`, `method`, `path` without query string, `statusCode`, `durationMs` — zero PII, tokens, or cookies logged), and echoed in `error.requestId`.
- **Envelope:** Success `{ success: true, data, meta? }`; Errors `{ success: false, error: { code, message, details?, requestId? } }`

---

## 1. Operational Health & Phase 3 Core Endpoints

### Health & Readiness (`@Public`)

| Method & Path | Auth | Behavior & Response |
| :--- | :--- | :--- |
| `GET /api/v1/health` | Public | Liveness check (`{ status: 'ok', timestamp }`) |
| `GET /api/v1/health/ready` | Public | Database readiness check executing `SELECT 1` via `PrismaService`. Returns `200` (`{ status: 'ready', database: 'up', timestamp }`) when reachable, or sanitized `503 Service Unavailable` (`{ code: 'SERVICE_UNAVAILABLE', message: 'Database unavailable', requestId }`) when unreachable (never exposes SQL errors or credentials). |

### Authentication & Audit

| Method & Path | Roles / Permissions | Scope / Request & Response Notes |
| :--- | :--- | :--- |
| `POST /auth/login` | Public (throttled `10/min`) | `{ email, password, institutionCode? }` -> issues `accessToken`, `expiresIn`, `user`, sets `jwt_refresh` HTTP-only cookie |
| `POST /auth/refresh` | Public (cookie, `20/min`) | Rotates `jwt_refresh` cookie and returns `{ accessToken, expiresIn }` |
| `POST /auth/logout` | Authenticated | Revokes current session and clears `jwt_refresh` cookie |
| `GET /auth/me` | Authenticated | Current user profile & verified role codes |
| `GET /auth/sessions` | Authenticated | Active and recent sessions for caller |
| `DELETE /auth/sessions/:id` | Authenticated | Revokes specific caller session (`ParseUUIDPipe`) |
| `POST /auth/sessions/revoke-all` | Authenticated | Revokes all active caller sessions and clears cookie |
| `POST /auth/forgot-password` | Public (`5/min`) | `{ email, institutionCode? }` -> enumeration-safe response |
| `POST /auth/reset-password` | Public (`5/min`) | `{ token, newPassword }` -> single-use token reset |
| `POST /auth/change-password` | Authenticated (`5/min`) | `{ currentPassword, newPassword }` -> updates password and revokes other sessions |
| `GET /audit-logs` | `DEPARTMENT_COORDINATOR` (`AUDIT_READ`) | Paginated read-only institution audit trail (`AuditLogQueryDto`: `actorId`, `action`, `entityType`, `entityId`, `from`, `to`, pagination) |
| `GET /audit-logs/:id` | `DEPARTMENT_COORDINATOR` (`AUDIT_READ`) | Single immutable audit record (`ParseUUIDPipe`) |
| `GET /security-events` | `DEPARTMENT_COORDINATOR` (`AUDIT_READ`) | Paginated security events (`SecurityEventQueryDto`) |

### Users & Departments

| Method & Path | Roles / Permissions | Notes |
| :--- | :--- | :--- |
| `GET /users` | `DEPARTMENT_COORDINATOR` (`USERS_READ`) | `UserQueryDto` (`role`, `isActive`, `search`, pagination/sort) -> `{ data[], meta }` |
| `GET /users/:id` | `DEPARTMENT_COORDINATOR` (`USERS_READ`) | User profile & role assignments |
| `POST /users` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Creates user with roles (`DEPARTMENT_COORDINATOR` / `STUDENT`) |
| `PATCH /users/:id` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Updates profile fields |
| `PATCH /users/:id/roles` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Replaces assigned roles (audited) |
| `PATCH /users/:id/status` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Activates/deactivates account and revokes active sessions |
| `POST /users/:id/reset-password` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Coordinator-initiated password reset |
| `DELETE /users/:id` | `DEPARTMENT_COORDINATOR` (`USERS_MANAGE`) | Soft-delete / archive user (`deletedAt`) |
| `GET /departments` | Authenticated (`ACADEMIC_READ`) | Institution departments (`DepartmentQueryDto`) |
| `GET /departments/:id` | Authenticated (`ACADEMIC_READ`) | Department details |
| `GET /departments/:id/statistics` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_READ`) | Department counts (`programsCount`, `branchesCount`, `activeEnrollmentsCount`, `activeCoordinatorsCount`) |
| `POST /departments` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates department |
| `PATCH /departments/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Updates department name/active state |
| `PATCH /departments/:id/hod` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Assigns or unassigns department lead (`{ hodUserId }`) |

### Academic Structure (Including Stage 2 Lifecycle Completeness)

| Method & Path | Roles / Permissions | Notes |
| :--- | :--- | :--- |
| `GET /campuses` | Authenticated (`ACADEMIC_READ`) | Lists non-deleted campuses (`AcademicListQueryDto`) |
| `POST /campuses` | `DEPARTMENT_COORDINATOR` (`INSTITUTION_MANAGE`) | Creates campus |
| `PATCH /campuses/:id` | `DEPARTMENT_COORDINATOR` (`INSTITUTION_MANAGE`) | `UpdateCampusDto` (`name?`, `address?`, `isActive?`) -> audited (`CAMPUS_UPDATED`) |
| `DELETE /campuses/:id` | `DEPARTMENT_COORDINATOR` (`INSTITUTION_MANAGE`) | Soft-archives campus (`deletedAt`, `isActive: false`); returns `409 Conflict` if active departments exist; audited (`CAMPUS_ARCHIVED`) |
| `GET /programs` | Authenticated (`ACADEMIC_READ`) | Lists programs (`ProgramQueryDto`: `departmentId?`, `isActive?`, search/pagination) |
| `POST /programs` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates program under department |
| `PATCH /programs/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | `UpdateProgramDto` (`name?`, `durationYears?`, `isActive?`) -> audited (`PROGRAM_UPDATED`) |
| `DELETE /programs/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Soft-archives program; returns `409` if non-archived branches exist; audited (`PROGRAM_ARCHIVED`) |
| `GET /branches` | Authenticated (`ACADEMIC_READ`) | Lists branches (`BranchQueryDto`: `programId?`, `departmentId?`, search/pagination) |
| `POST /branches` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates branch under program |
| `PATCH /branches/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | `UpdateBranchDto` (`name?`, `isActive?`) -> audited (`BRANCH_UPDATED`) |
| `DELETE /branches/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Soft-archives branch; returns `409` if sections, enrollments, or active assignments depend on it; audited (`BRANCH_ARCHIVED`) |
| `GET /academic-years` | Authenticated (`ACADEMIC_READ`) | Lists academic years |
| `POST /academic-years` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates academic year (`isCurrent` toggles prior current year atomically) |
| `PATCH /academic-years/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | `UpdateAcademicYearDto` (`label?`, `startDate?`, `endDate?`, `isCurrent?`, `isActive?`); validates date order & uniqueness -> audited (`ACADEMIC_YEAR_UPDATED`) |
| `DELETE /academic-years/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Soft-archives non-current year; returns `409` if `isCurrent` or dependent semesters, sections, enrollments, or active assignments exist; audited (`ACADEMIC_YEAR_ARCHIVED`) |
| `GET /sections` | Authenticated (`ACADEMIC_READ`) | Lists sections (`SectionQueryDto`) |
| `POST /sections` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates section for branch & academic year |
| `PATCH /sections/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | `UpdateSectionDto` (`name?`, `capacity?`, `isActive?`) -> audited (`SECTION_UPDATED`) |
| `DELETE /sections/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Soft-archives section; returns `409` if enrollments or active coordinator assignments depend on it; audited (`SECTION_ARCHIVED`) |
| `GET /semesters` | Authenticated (`ACADEMIC_READ`) | Lists semesters & deadlines (`SemesterQueryDto`) |
| `POST /semesters` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Creates semester with submission deadline & grace policy |
| `PATCH /semesters/:id/policy` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | `UpdateSemesterPolicyDto` |
| `PATCH /semesters/:id/close` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Closes semester (blocks new/submitted achievements) |

### Coordinators & Students

| Method & Path | Roles / Permissions | Scope & Response Notes |
| :--- | :--- | :--- |
| `GET /coordinators/assignments` | `DEPARTMENT_COORDINATOR` (`COORDINATORS_READ`) | Institution-wide coordinator assignments list |
| `POST /coordinators/assignments` | `DEPARTMENT_COORDINATOR` (`COORDINATORS_MANAGE`) | Assigns coordinator to `(departmentId, branchId?, academicYearId?, sectionId?)` |
| `PATCH /coordinators/assignments/:id/deactivate` | `DEPARTMENT_COORDINATOR` (`COORDINATORS_MANAGE`) | Deactivates assignment while preserving history |
| `GET /coordinators/my-students` | `DEPARTMENT_COORDINATOR` (`STUDENTS_READ`) | `ScopeGuard` active. Returns paginated `StudentEnrollment[]` with nested `{ student: { id, enrollmentNumber, rollNumber, status, user: { id, fullName, email, phone } }, branch, academicYear, section, semester }`. |
| `GET /coordinators/workload` | `DEPARTMENT_COORDINATOR` (`COORDINATORS_READ`) | Institution coordinator workload & review activity summary |
| `GET /students/me` | `STUDENT` (`STUDENTS_READ`) | Authenticated student's own profile & enrollment history (`selfOnlyRoute`) |
| `PATCH /students/me` | `STUDENT` (`STUDENTS_SELF_UPDATE`) | Updates permitted self contact fields (`phone?`, `avatarUrl?`) only |
| `POST /students/bulk-import/preview` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Multipart CSV/XLSX dry-run validation preview (max 5 MB) |
| `POST /students/bulk-import/commit` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Atomic all-or-nothing import (`0` errors required) |
| `GET /students` | `DEPARTMENT_COORDINATOR` (`STUDENTS_READ`) | Institution-wide list (`StudentQueryDto`: search, department/branch/year/section/semester/status filters) |
| `GET /students/:id` | Student owner or `DEPARTMENT_COORDINATOR` (`STUDENTS_READ`) | `ScopeGuard` (`studentId: 'id'`) profile & enrollment history |
| `POST /students` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Creates student user, profile, and initial enrollment |
| `PATCH /students/:id` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Updates student profile details |
| `POST /students/:id/enrollments` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Promotes/enrolls student while preserving prior enrollment history |
| `PATCH /students/:id/status` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Updates lifecycle status (`ACTIVE`/`GRADUATED`/`SUSPENDED`/`DROPPED`/`ARCHIVED`) |
| `DELETE /students/:id` | `DEPARTMENT_COORDINATOR` (`STUDENTS_MANAGE`) | Soft-archives student profile & deactivates user account |

---

## 2. Phase 4 — Module 1: Achievement Management

| Method & Path | Roles / Permissions | Scope Enforcement | Request / Query DTO |
| :--- | :--- | :--- | :--- |
| `GET /achievement-categories` | Authenticated (`ACADEMIC_READ`) | Institution | `CategoryQueryDto` (`isActive`, pagination, search) |
| `POST /achievement-categories` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Institution | `CreateAchievementCategoryDto` (`code`, `name`, `requiresCertificate`, `maxPoints`, `rulesJson`) |
| `PATCH /achievement-categories/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Institution | `UpdateAchievementCategoryDto` |
| `DELETE /achievement-categories/:id` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Institution | Soft-archive (`deletedAt`) |
| `GET /achievements` | Authenticated (`ACHIEVEMENTS_READ`) | Institution | `AchievementCatalogQueryDto` (`categoryId`, `level`, search) |
| `POST /achievements` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Institution | `CreateAchievementCatalogDto` |
| `GET /submissions/my` | `STUDENT` (`ACHIEVEMENTS_READ`) | `selfOnlyRoute` | `SubmissionQueryDto` (`status`, `categoryId`, `semesterId`, `isLate`, sort/pagination) |
| `GET /submissions` | `DEPARTMENT_COORDINATOR` (`ACHIEVEMENTS_READ`) | Institution (`ScopeGuard`) | `SubmissionQueryDto` (`departmentId`, `branchId`, `academicYearId`, `sectionId`, `status`, `isLate`) |
| `POST /submissions` | `STUDENT` (`ACHIEVEMENTS_SUBMIT`) | `selfOnlyRoute` | `CreateSubmissionDto` (`categoryId`, `enrollmentId?`, `eventName`, `organizerName`, `level`, `achievementDate`, `submitNow?`) |
| `GET /submissions/:id` | Student owner or `DEPARTMENT_COORDINATOR` (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Sanitized detail with certificates (omits `storagePublicId`), reviews, history |
| `GET /submissions/:id/history` | Same as `GET /submissions/:id` | `ScopeGuard` (`submissionId: 'id'`) | Status transitions and review log |
| `PATCH /submissions/:id` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | `UpdateSubmissionDto` (permitted in `DRAFT` or `CHANGES_REQUESTED` only) |
| `POST /submissions/:id/submit` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | Enforces semester window (`isLate` grace flag), certificate presence, increments `submissionVersion` on resubmission |
| `DELETE /submissions/:id` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | Soft-delete (`DRAFT` only) |

---

## 3. Phase 4 — Module 2: Certificate Management

| Method & Path | Roles / Permissions | Scope Enforcement | Validation & Security Notes |
| :--- | :--- | :--- | :--- |
| `POST /submissions/:submissionId/certificates` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`submissionId`) | Multipart `file` in memory; checks `CERTIFICATE_MAX_FILE_BYTES`, magic bytes (`%PDF-`, JPEG, PNG), MIME/extension match, computes SHA-256, flags duplicates (`FLAGGED_DUPLICATE`, never hard-blocks), uploads to Cloudinary `authenticated` storage, cleans up orphans on DB rollback |
| `GET /submissions/:submissionId/certificates` | Student owner or `DEPARTMENT_COORDINATOR` (`CERTIFICATES_READ`) | `ScopeGuard` (`submissionId`) | Returns metadata without `storagePublicId` |
| `GET /certificates/:id` | Same as list (`CERTIFICATES_READ`) | `ScopeGuard` (`certificateId: 'id'`) | Returns certificate metadata + submission summary |
| `GET /certificates/:id/download` | Same as list (`CERTIFICATES_READ`) | `ScopeGuard` (`certificateId: 'id'`) | Query `CertificateAccessQueryDto` (`mode=preview\|download`); returns short-lived signed Cloudinary URL (`expiresInSeconds`), audits `CERTIFICATE_ACCESSED` |
| `GET /certificates/:id/duplicates` | `DEPARTMENT_COORDINATOR` (`CERTIFICATES_READ`; denied to `STUDENT`) | `ScopeGuard` (`certificateId: 'id'`) | Lists matching SHA-256 certificates across the institution |
| `POST /certificates/:id/replace` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`certificateId: 'id'`) | Archives prior cert (`ARCHIVED`), creates new cert; purges Cloudinary asset only for unsubmitted `DRAFT` v1 |
| `DELETE /certificates/:id` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`certificateId: 'id'`) | Soft-deletes editable submission certificate (`DRAFT` / `CHANGES_REQUESTED`) |
| `POST /certificates/:id/archive` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_OVERRIDE`) | `ScopeGuard` (`certificateId: 'id'`) | `ArchiveCertificateDto` (`reason?`); non-destructive archival preserving history |

---

## 4. Phase 4 — Module 3: Approval Workflow

| Method & Path | Roles / Permissions | Scope Enforcement | Rules & Concurrency |
| :--- | :--- | :--- | :--- |
| `GET /reviews/queue` | `DEPARTMENT_COORDINATOR` (`ACHIEVEMENTS_READ`) | `ScopeGuard` (institution-wide) | `ReviewQueueQueryDto` (`status`, `includeDecided`, `hasDuplicateWarning`, hierarchy filters); rejects `status=DRAFT` (`400`); flags `hasDuplicateWarning` |
| `GET /reviews/submissions/:id` | Same as queue (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Returns submission, certificates + `duplicateSummary`, `reviews`, `statusHistory` |
| `GET /submissions/:id/reviews` | Same + Student owner (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Complete review & status timeline |
| `POST /submissions/:id/start-review` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` (`submissionId: 'id'`) | `SUBMITTED -> UNDER_REVIEW` with optimistic compare-and-set (`409` on race) |
| `POST /submissions/:id/approve` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` | `ApproveSubmissionDto` (`remarks?`); marks active certs `VERIFIED` |
| `POST /submissions/:id/reject` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` | `MandatoryRemarksDecisionDto` (`remarks` min 3 chars); marks active certs `REJECTED` |
| `POST /submissions/:id/request-correction` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` | `MandatoryRemarksDecisionDto` (`remarks` min 3 chars); enables student edit + resubmission |
| `POST /submissions/:id/override` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_OVERRIDE`) | `ScopeGuard` (`submissionId: 'id'`) | `AdminOverrideSubmissionDto` (`decision`: `APPROVED\|REJECTED\|CHANGES_REQUESTED`, mandatory `overrideReason` min 5 chars, `remarks?`) |

---

## 5. Phase 4 — Module 4: Notifications, Preferences & Announcements

### Notifications & Preferences

| Method & Path | Roles / Permissions | Scope / Behavior | DTO / Response |
| :--- | :--- | :--- | :--- |
| `GET /notifications` | Any authenticated user | Strictly self (`userId === actor.userId`, non-deleted) | `NotificationsQueryDto` (`isRead`, `type`, `priority`, `includeExpired`, `includeArchived`, `sortBy`, search/pagination) |
| `GET /notifications/unread-count` | Any authenticated user | Self unread, non-expired, non-archived count | `{ unreadCount: number }` |
| `PATCH /notifications/:id/read` | Any authenticated user | Self only (`403` on foreign user recipient ID) | Marks notification read (`isRead: true`, `readAt`) |
| `PATCH /notifications/read-all` | Any authenticated user | Self unread only | `{ updatedCount: number }` |
| `DELETE /notifications/:id` | Any authenticated user | Self only (`403` on foreign user recipient ID) | Soft-deletes/archives recipient row (`deletedAt`, `archivedAt`) |
| `GET /notification-preferences/me` | Any authenticated user | Self only | Returns saved preferences or defaults (`inAppEnabled: true`, `emailEnabled: true`, `announcementEmailEnabled: true`, `deadlineRemindersEnabled: true`) |
| `PATCH /notification-preferences/me` | Any authenticated user | Self only (`forbidNonWhitelisted` rejects `userId`) | `UpdateNotificationPreferencesDto`; audited via `NOTIFICATION_PREFERENCES_UPDATED` |
| `POST /notifications/deadline-reminders` | `DEPARTMENT_COORDINATOR` (`ACADEMIC_MANAGE`) | Institution semesters due within `withinHours` | `DispatchDeadlineRemindersDto` (`withinHours` 1..336, default 72); daily bucket idempotent |

### Announcements

| Method & Path | Roles / Permissions | Scope / Audience Rules | DTO / Lifecycle |
| :--- | :--- | :--- | :--- |
| `POST /announcements` | `DEPARTMENT_COORDINATOR` (`ANNOUNCEMENTS_MANAGE`) | Can publish institution-wide (`departmentId: null`) or department-scoped announcements targeting any active roles (`DEPARTMENT_COORDINATOR`, `STUDENT`, or all). | `CreateAnnouncementDto` (`title`, `content`, `category`, `priority`, `departmentId?`, `targetRoles[]`, `startsAt?`, `expiresAt?`, `publishNow?`, `scheduledFor?`) |
| `PATCH /announcements/:id` | `DEPARTMENT_COORDINATOR` (`ANNOUNCEMENTS_MANAGE`) | Editable only in `DRAFT` or `SCHEDULED` | `UpdateAnnouncementDto` |
| `POST /announcements/:id/publish` | `DEPARTMENT_COORDINATOR` (`ANNOUNCEMENTS_MANAGE`) | Transitions `DRAFT`/`SCHEDULED` -> `PUBLISHED` (or `SCHEDULED`); dispatches `ANNOUNCEMENT_PUBLISHED` idempotently | `PublishAnnouncementDto` (`scheduledFor?`) |
| `POST /announcements/:id/archive` | `DEPARTMENT_COORDINATOR` (`ANNOUNCEMENTS_MANAGE`) | Sets `status=ARCHIVED`, `isActive=false`, `archivedAt=now` | Audited via `ANNOUNCEMENT_ARCHIVED` |
| `GET /announcements` | Authenticated (`ANNOUNCEMENTS_READ`) | Readers see active published announcements matching `(departmentId IS NULL OR userDept)` AND `(targetRoles IS EMPTY OR userRoles)` within `startsAt..expiresAt`. `includeManageView=true` permitted for `DEPARTMENT_COORDINATOR`. | `AnnouncementQueryDto` (`status`, `departmentId`, `category`, `priority`, `unreadOnly`, `includeManageView`, `sortBy`, search/pagination) |
| `GET /announcements/:id` | Authenticated (`ANNOUNCEMENTS_READ`) | Returns `403` if outside user's department, role audience, or unpublished draft | Includes `isRead` & `readAt` |
| `POST /announcements/:id/read` | Authenticated (`ANNOUNCEMENTS_READ`) | Verifies visibility first (`403` if unauthorized), upserts `AnnouncementRead` | `{ announcementId, isRead: true, readAt }` |

### Mandatory vs Preference-Controlled Notification Policy

- **Mandatory In-App (`inAppEnabled=false` cannot suppress):** `ACHIEVEMENT_APPROVED`, `ACHIEVEMENT_REJECTED`, `ACHIEVEMENT_CHANGES_REQUESTED`, `SYSTEM`.
- **Preference-Controlled In-App (`inAppEnabled` respected):** `ACHIEVEMENT_SUBMITTED`, `ACHIEVEMENT_UNDER_REVIEW`, `ACHIEVEMENT_RESUBMITTED`, `CERTIFICATE_UPLOADED`, `CERTIFICATE_REPLACED`, `ANNOUNCEMENT_PUBLISHED`, `DEADLINE_REMINDER`.
- **Email Eligibility (`emailEnabled` must be `true`):**
  - Critical workflow emails sent: `ACHIEVEMENT_SUBMITTED`, `ACHIEVEMENT_RESUBMITTED`, `ACHIEVEMENT_APPROVED`, `ACHIEVEMENT_REJECTED`, `ACHIEVEMENT_CHANGES_REQUESTED`, `SYSTEM`.
  - Deadline reminders: requires `emailEnabled && deadlineRemindersEnabled`.
  - Announcements: requires `emailEnabled && announcementEmailEnabled` **and** `priority` in `{HIGH, CRITICAL}`.
  - Low-priority in-app-only (no email sent): `ACHIEVEMENT_UNDER_REVIEW`, `CERTIFICATE_UPLOADED`, `CERTIFICATE_REPLACED`.
- **Audits & History:** Disabling notification preferences never disables `AuditLog`, `SecurityEvent`, `AchievementStatusHistory`, or `AchievementReview` records.

### Automatic Background Schedulers (Production Runtime)

`NotificationSchedulerService` (`OnModuleInit` / `OnModuleDestroy`, zero external queue/cron dependency) automatically starts bounded, overlap-guarded `.unref()` intervals in non-test runtimes (auto-disabled when `NODE_ENV=test` or Jest is active unless `NOTIFICATION_SCHEDULERS_ENABLED=true`):

| Job | Env Interval (Default) | Behavior & Multi-Instance Safety |
| :--- | :--- | :--- |
| Email Outbox Retry Worker | `OUTBOX_POLL_INTERVAL_MS` (`30000` ms) | Processes `PENDING` and due `FAILED` (`nextRetryAt <= now`) outbox rows in batches of 50 using optimistic compare-and-set leasing (`updateMany`) so concurrent workers never double-send. Retries up to 5 attempts (`1m, 2m, 4m, 8m` backoff) and retains permanently failed rows (`nextRetryAt = null`). |
| Scheduled Announcement Publisher | `ANNOUNCEMENT_POLL_INTERVAL_MS` (`60000` ms) | Archives expired `SCHEDULED` announcements (`expiresAt <= now`) without publishing; atomically claims eligible `SCHEDULED` announcements (`startsAt <= now` / `publishedAt <= now`) inside `prisma.$transaction`, writes `ANNOUNCEMENT_PUBLISHED` audit log, and dispatches idempotent `ANNOUNCEMENT_PUBLISHED:{id}` notifications once. |
| Deadline Reminder Dispatcher | `DEADLINE_REMINDER_POLL_INTERVAL_MS` (`3600000` ms), `DEADLINE_REMINDER_WINDOW_HOURS` (`72` h) | Scans active institutions (`ACTIVE` non-closed semesters `closedAt IS NULL` due within window), notifies active enrolled students (`StudentStatus.ACTIVE`, `EnrollmentStatus.ACTIVE`, `User.isActive=true`), and deduplicates across instances/runs via `DEADLINE_REMINDER:{semesterId}:{YYYY-MM-DD}`. Manual admin endpoint `POST /notifications/deadline-reminders` remains available. |

---

## 6. Phase 6 — Stage 3: Reporting & Exports (`/api/v1/reports`)

All reporting endpoints require JWT authentication, `RolesGuard`, and `ScopeGuard`.

### Report Endpoints

| Method & Path | Required Permission & Roles | Scope & Query DTO | Behavior & Response |
| :--- | :--- | :--- | :--- |
| `GET /reports/departments` | `REPORTS_READ` (`DEPARTMENT_COORDINATOR`) | `ReportFilterQueryDto` (`departmentId`, `branchId`, `academicYearId`, `sectionId`, `semesterId`, `categoryId`, `status`, `from`, `to`, `search`, `page`, `limit`, `sortOrder`) | Department student, coordinator, and non-draft submission counts across the institution. |
| `GET /reports/students` | `REPORTS_READ` | `ReportFilterQueryDto` | Active student achievement counts and approved category points (`AchievementCategory.maxPoints`) within authorized institution scope. |
| `GET /reports/semesters` | `REPORTS_READ` | `ReportFilterQueryDto` | Semester timeliness breakdown (on-time vs `isLate`, approved/pending/rejected) within authorized institution scope. |
| `GET /reports/sections` | `REPORTS_READ` | `ReportFilterQueryDto` | Section-level participation rate vs active cohort headcount and submission outcomes. |
| `GET /reports/categories` | `REPORTS_READ` | `ReportFilterQueryDto` | Category utilization, approval breakdown, and total awarded points. |
| `GET /reports/pending-submissions` | `REPORTS_READ` | `ReportFilterQueryDto` | Pending `SUBMITTED` / `UNDER_REVIEW` queue items with calculated `ageDays` and `isLate` flag. |
| `GET /reports/approvals` | `REPORTS_READ` | `ReportFilterQueryDto` | Historical `AchievementReview` decisions including `isAdminOverride`, `overrideReason`, and reviewer identity. |
| `GET /reports/coordinators` | `REPORTS_READ` | `ReportFilterQueryDto` | Coordinator assignment summary, assigned student headcount, pending queue count, and review activity breakdown. |
| `GET /reports/history` | `REPORTS_READ` | `ExportHistoryQueryDto` (`reportType`, `format`, `page`, `limit`, `sortOrder`) | Institution-wide `ExportLog` list for `DEPARTMENT_COORDINATOR`. |
| `POST /reports/export` | `REPORTS_EXPORT` (`DEPARTMENT_COORDINATOR`) | `ExportReportDto` (`reportType`, `format`: `CSV \| XLSX \| PDF`, plus report filters) | Streams downloadable attachment with `Content-Disposition`, `X-Export-Row-Count`, `X-Export-Log-Id`, and `X-Report-Job-Id` CORS-exposed headers. Persists `ReportJob` (`COMPLETED`), `ExportLog`, and `AuditLog` (`REPORT_EXPORTED`) in a single database transaction. |

### Security & Integrity Controls

- **CSV Formula Injection Neutralization:** Any string cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (including leading whitespace) is neutralized with a leading apostrophe (`'`) during CSV generation.
- **Draft Exclusion:** Unsubmitted `DRAFT` achievement rows are excluded from institutional/department reports and exports.
- **Binary Download Delivery:** `POST /reports/export` writes binary/CSV streams directly to Express `Response`, bypassing the JSON `ResponseInterceptor`, with CORS `exposedHeaders` preserving attachment filenames in browser clients.
