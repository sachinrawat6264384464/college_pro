# Database & Schema Documentation (Neon PostgreSQL + Prisma)

- **Database Engine:** Neon PostgreSQL (`DATABASE_URL` pooled via PgBouncer for runtime queries; `DIRECT_URL` direct TLS for Prisma migrations)
- **ORM:** Prisma (`apps/api/prisma/schema.prisma`)
- **Applied Migrations:**
  1. `0001_init` — Core institutional hierarchy, RBAC/sessions, student enrollment history, coordinator scope assignments, achievement categories/submissions/reviews/history, certificates, notifications baseline, reporting jobs, and immutable audit/security logs.
  2. `0002_notifications_and_announcements` — Non-destructive additive migration introducing idempotent notifications, user notification preferences, retry-safe email outbox columns, announcement lifecycle/priority/category/visibility windows, and per-user announcement read receipts.

---

## 1. Notification & Announcement Tables (Module 4)

### `notifications`
- Stores institutional notification events (`type`, `priority`: `LOW | NORMAL | HIGH | CRITICAL`, `title`, `message`, `entityType`, `entityId`, `expiresAt`, `idempotencyKey`).
- **Unique Constraint:** `@@unique([institutionId, idempotencyKey])` — prevents duplicate notifications across retries while allowing multiple `NULL` keys for ad-hoc notifications.
- **Indexes:** `[institutionId, createdAt]`, `[institutionId, type, createdAt]`.

### `notification_recipients`
- Links each `Notification` to target `User` recipients (`isRead`, `readAt`, `archivedAt`, `deletedAt`).
- **Unique Constraint:** `@@unique([notificationId, userId])`.
- **Indexes:** `[userId, deletedAt, isRead, createdAt]`, `[userId, isRead, createdAt]` for O(log N) unread counts and paginated inbox reads.

### `notification_logs`
- Serves both audit of `IN_APP` dispatch and the **transactional email outbox** (`channel`: `IN_APP | EMAIL`, `userId`, `recipientEmail`, `status`: `PENDING | SENT | FAILED`, `payloadJson`, `attemptCount`, `nextRetryAt`, `idempotencyKey`, `errorMessage`, `sentAt`).
- **Unique Constraint:** `idempotency_key` unique — guarantees each `(notificationId, EMAIL, userId)` queues at most one outbox entry.
- **Indexes:** `[notificationId, channel, status]`, `[channel, status, nextRetryAt]` for claiming due/retryable email jobs with optimistic row leasing.

### `user_notification_preferences`
- Per-user preference controls (`userId` `@unique`, `institutionId`, `inAppEnabled`, `emailEnabled`, `announcementEmailEnabled`, `deadlineRemindersEnabled`).
- Defaults to `true` across all channels when absent; updates are strictly self-scoped to `actor.userId`.

### `announcements`
- Institutional (`departmentId IS NULL`) and departmental (`departmentId IS NOT NULL`) announcements with `category`, `priority`, `status` (`DRAFT | SCHEDULED | PUBLISHED | ARCHIVED`), `targetRoles` (`RoleCode[]`), `startsAt`, `publishedAt`, `expiresAt`, `archivedAt`, `isActive`, `deletedAt`.
- **Indexes:** `[institutionId, isActive, publishedAt]`, `[institutionId, status, publishedAt]`, `[departmentId, status]`.

### `announcement_reads`
- Per-user read receipt join table (`announcementId`, `userId`, `readAt`) with `@@unique([announcementId, userId])` and `@@index([userId, readAt])`.

---

## 2. Transactional Outbox & Consistency Guarantees

1. Business mutations (`submitSubmission`, `startReview`, `decideByCoordinator`, `overrideByAdmin`, `uploadForSubmission`, `replaceCertificate`, `AnnouncementsService.publish`) call `NotificationDispatcherService` **inside the same `prisma.$transaction`** as state updates and `AuditLog` writes.
2. Idempotency checks use `createMany(..., { skipDuplicates: true })` (`ON CONFLICT DO NOTHING`) so duplicate event replays return cleanly without aborting the surrounding PostgreSQL transaction.
3. Email outbox rows (`channel = EMAIL`, `status = PENDING`) commit atomically with the in-app notification, then `NotificationOutboxService.flushNotification()` sends via `MailService` **after** the transaction commits — ensuring SMTP outages never lose in-app notifications or roll back business decisions, while failed emails enter exponential backoff (`1m, 2m, 4m, 8m, ...` up to 5 attempts).
4. **Optimistic Outbox Leasing & Scheduled Recovery:** `NotificationSchedulerService` automatically runs a startup catch-up pass (`+100ms`) and bounded intervals so pending outbox jobs, due `SCHEDULED` announcements, and deadline reminders recover cleanly across restarts. Concurrent workers claim outbox rows atomically via `notification_logs` compare-and-set `updateMany` (`attemptCount < 5` AND `(nextRetryAt IS NULL OR nextRetryAt <= now)`) and claim `SCHEDULED` announcements conditionally (`status = SCHEDULED -> PUBLISHED`) inside `prisma.$transaction`, preventing duplicate sends/publications across instances. Expired `SCHEDULED` rows (`expiresAt <= now`) are transitioned directly to `ARCHIVED` without notification fan-out.
