# API Documentation — Enterprise College Management System (`/api/v1`)

- **Base URL:** `/api/v1` (URI versioning; Swagger JSON at `/api/docs-json` in non-production)
- **Authentication:** Bearer JWT Access Token + Rotating HTTP-Only Refresh Cookie (`jwt_refresh`)
- **Envelope:** Success `{ success: true, data, meta? }`; Errors `{ success: false, error: { code, message, details?, requestId? } }`

---

## 1. Phase 3 Core Endpoints (Summary)

- **Health:** `GET /api/v1/health`, `GET /api/v1/health/ready` (`@Public`)
- **Auth:** `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`, `GET /auth/sessions`, `POST /auth/sessions/:id/revoke`
- **Audit:** `GET /audit/logs`, `GET /audit/security-events` (`SUPER_ADMIN`, `COLLEGE_ADMIN`, `AUDITOR`; `AUDIT_READ`)
- **Users:** `GET /users`, `POST /users`, `GET /users/:id`, `PATCH /users/:id`, `DELETE /users/:id` (`USERS_READ`/`USERS_MANAGE`)
- **Academic:** Campuses, Departments, Programs, Branches, Academic Years, Sections, Semesters under `/academic/*`
- **Coordinators:** `GET /coordinators/assignments`, `POST /coordinators/assignments`, `PATCH /coordinators/assignments/:id`, `DELETE /coordinators/assignments/:id`, `GET /coordinators/my-assignments`
- **Students:** `GET /students`, `POST /students`, `GET /students/:id`, `PATCH /students/:id`, `POST /students/:id/enrollments`, `PATCH /students/:id/status`, `POST /students/bulk-import/preview`, `POST /students/bulk-import/commit`

---

## 2. Phase 4 — Module 1: Achievement Management

| Method & Path | Roles / Permissions | Scope Enforcement | Request / Query DTO |
| :--- | :--- | :--- | :--- |
| `GET /achievement-categories` | Authenticated (`ACADEMIC_READ`) | Institution | `CategoryQueryDto` (`isActive`, pagination, search) |
| `POST /achievement-categories` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`ACADEMIC_MANAGE`) | Institution | `CreateAchievementCategoryDto` (`code`, `name`, `requiresCertificate`, `maxPoints`, `rulesJson`) |
| `PATCH /achievement-categories/:id` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`ACADEMIC_MANAGE`) | Institution | `UpdateAchievementCategoryDto` |
| `DELETE /achievement-categories/:id` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`ACADEMIC_MANAGE`) | Institution | Soft-archive (`deletedAt`) |
| `GET /achievements` | Authenticated (`ACHIEVEMENTS_READ`) | Institution | `AchievementCatalogQueryDto` (`categoryId`, `level`, search) |
| `POST /achievements` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`ACADEMIC_MANAGE`) | Institution | `CreateAchievementCatalogDto` |
| `GET /submissions/my` | `STUDENT` (`ACHIEVEMENTS_READ`) | `selfOnlyRoute` | `SubmissionQueryDto` (`status`, `categoryId`, `semesterId`, `isLate`, sort/pagination) |
| `GET /submissions` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD`, `DEPARTMENT_COORDINATOR`, `FACULTY`, `AUDITOR` (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`buildEnrollmentWhereFilter`) | `SubmissionQueryDto` (`departmentId`, `branchId`, `academicYearId`, `sectionId`, `status`, `isLate`) |
| `POST /submissions` | `STUDENT` (`ACHIEVEMENTS_SUBMIT`) | `selfOnlyRoute` | `CreateSubmissionDto` (`categoryId`, `enrollmentId?`, `eventName`, `organizerName`, `level`, `achievementDate`, `submitNow?`) |
| `GET /submissions/:id` | Student owner, scoped Coordinator/HOD/Faculty, Global Admin/Auditor (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Sanitized detail with certificates (omits `storagePublicId`), reviews, history |
| `GET /submissions/:id/history` | Same as `GET /submissions/:id` | `ScopeGuard` (`submissionId: 'id'`) | Status transitions and review log |
| `PATCH /submissions/:id` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | `UpdateSubmissionDto` (permitted in `DRAFT` or `CHANGES_REQUESTED` only) |
| `POST /submissions/:id/submit` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | Enforces semester window (`isLate` grace flag), certificate presence, increments `submissionVersion` on resubmission |
| `DELETE /submissions/:id` | `STUDENT` owner (`ACHIEVEMENTS_SUBMIT`) | `ScopeGuard` (`submissionId: 'id'`) | Soft-delete (`DRAFT` only) |

---

## 3. Phase 4 — Module 2: Certificate Management

| Method & Path | Roles / Permissions | Scope Enforcement | Validation & Security Notes |
| :--- | :--- | :--- | :--- |
| `POST /submissions/:submissionId/certificates` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`submissionId`) | Multipart `file` in memory; checks `CERTIFICATE_MAX_FILE_BYTES`, magic bytes (`%PDF-`, JPEG, PNG), MIME/extension match, computes SHA-256, flags duplicates (`FLAGGED_DUPLICATE`, never hard-blocks), uploads to Cloudinary `authenticated` storage, cleans up orphans on DB rollback |
| `GET /submissions/:submissionId/certificates` | Student owner, Coordinator, HOD, Admin, Auditor (`CERTIFICATES_READ`; denied to `FACULTY`) | `ScopeGuard` (`submissionId`, `allowFacultyRead: false`) | Returns metadata without `storagePublicId` |
| `GET /certificates/:id` | Same as list (`CERTIFICATES_READ`) | `ScopeGuard` (`certificateId: 'id'`) | Returns certificate metadata + submission summary |
| `GET /certificates/:id/download` | Same as list (`CERTIFICATES_READ`) | `ScopeGuard` (`certificateId: 'id'`) | Query `CertificateAccessQueryDto` (`mode=preview\|download`); returns short-lived signed Cloudinary URL (`expiresInSeconds`), audits `CERTIFICATE_ACCESSED` |
| `GET /certificates/:id/duplicates` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD`, `DEPARTMENT_COORDINATOR`, `AUDITOR` (`CERTIFICATES_READ`; denied to `STUDENT` & `FACULTY`) | `ScopeGuard` (`certificateId: 'id'`) | Lists matching SHA-256 certificates; masks `student` identity (`null`) outside reviewer scope |
| `POST /certificates/:id/replace` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`certificateId: 'id'`) | Archives prior cert (`ARCHIVED`), creates new cert; purges Cloudinary asset only for unsubmitted `DRAFT` v1 |
| `DELETE /certificates/:id` | `STUDENT` (`CERTIFICATES_UPLOAD`) | `ScopeGuard` (`certificateId: 'id'`) | Soft-deletes editable submission certificate (`DRAFT` / `CHANGES_REQUESTED`) |
| `POST /certificates/:id/archive` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`SUBMISSIONS_OVERRIDE`) | `ScopeGuard` (`certificateId: 'id'`) | `ArchiveCertificateDto` (`reason?`); non-destructive archival preserving history |

---

## 4. Phase 4 — Module 3: Approval Workflow

| Method & Path | Roles / Permissions | Scope Enforcement | Rules & Concurrency |
| :--- | :--- | :--- | :--- |
| `GET /reviews/queue` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD`, `DEPARTMENT_COORDINATOR`, `AUDITOR` (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`allowFacultyRead: false`) | `ReviewQueueQueryDto` (`status`, `includeDecided`, `hasDuplicateWarning`, hierarchy filters); rejects `status=DRAFT` (`400`); flags `hasDuplicateWarning` |
| `GET /reviews/submissions/:id` | Same as queue (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Returns submission, certificates + `duplicateSummary`, `reviews`, `statusHistory` |
| `GET /submissions/:id/reviews` | Same + Student owner (`ACHIEVEMENTS_READ`) | `ScopeGuard` (`submissionId: 'id'`) | Complete review & status timeline |
| `POST /submissions/:id/start-review` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` (`allowCoordinatorWrite: true`, `submissionId: 'id'`) | `SUBMITTED -> UNDER_REVIEW` with optimistic compare-and-set (`409` on race) |
| `POST /submissions/:id/approve` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` (`allowCoordinatorWrite: true`) | `ApproveSubmissionDto` (`remarks?`); marks active certs `VERIFIED` |
| `POST /submissions/:id/reject` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` (`allowCoordinatorWrite: true`) | `MandatoryRemarksDecisionDto` (`remarks` min 3 chars); marks active certs `REJECTED` |
| `POST /submissions/:id/request-correction` | `DEPARTMENT_COORDINATOR` (`SUBMISSIONS_REVIEW`) | `ScopeGuard` (`allowCoordinatorWrite: true`) | `MandatoryRemarksDecisionDto` (`remarks` min 3 chars); enables student edit + resubmission |
| `POST /submissions/:id/override` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`SUBMISSIONS_OVERRIDE`) | `ScopeGuard` (`submissionId: 'id'`) | `AdminOverrideSubmissionDto` (`decision`: `APPROVED\|REJECTED\|CHANGES_REQUESTED`, mandatory `overrideReason` min 5 chars, `remarks?`) |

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
| `POST /notifications/deadline-reminders` | `SUPER_ADMIN`, `COLLEGE_ADMIN` (`ACADEMIC_MANAGE`) | Institution semesters due within `withinHours` | `DispatchDeadlineRemindersDto` (`withinHours` 1..336, default 72); daily bucket idempotent |

### Announcements

| Method & Path | Roles / Permissions | Scope / Audience Rules | DTO / Lifecycle |
| :--- | :--- | :--- | :--- |
| `POST /announcements` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD` (`ANNOUNCEMENTS_MANAGE`) | Admin: institution-wide (`departmentId: null`) or any active dept. HOD: MUST provide `departmentId` inside `hodDepartmentIds` (`403` if null or foreign dept). Coordinator denied (`403`). | `CreateAnnouncementDto` (`title`, `content`, `category`, `priority`, `departmentId?`, `targetRoles[]`, `startsAt?`, `expiresAt?`, `publishNow?`, `scheduledFor?`) |
| `PATCH /announcements/:id` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD` (`ANNOUNCEMENTS_MANAGE`) | Same department authority check; editable only in `DRAFT` or `SCHEDULED` | `UpdateAnnouncementDto` |
| `POST /announcements/:id/publish` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD` (`ANNOUNCEMENTS_MANAGE`) | Transitions `DRAFT`/`SCHEDULED` -> `PUBLISHED` (or `SCHEDULED`); dispatches `ANNOUNCEMENT_PUBLISHED` idempotently | `PublishAnnouncementDto` (`scheduledFor?`) |
| `POST /announcements/:id/archive` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `HOD` (`ANNOUNCEMENTS_MANAGE`) | Sets `status=ARCHIVED`, `isActive=false`, `archivedAt=now` | Audited via `ANNOUNCEMENT_ARCHIVED` |
| `GET /announcements` | Authenticated (`ANNOUNCEMENTS_READ`) | Readers see active published announcements matching `(departmentId IS NULL OR userDept)` AND `(targetRoles IS EMPTY OR userRoles)` within `startsAt..expiresAt`. `includeManageView=true` permitted only for Admins and HODs (own dept). | `AnnouncementQueryDto` (`status`, `departmentId`, `category`, `priority`, `unreadOnly`, `includeManageView`, `sortBy`, search/pagination) |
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
