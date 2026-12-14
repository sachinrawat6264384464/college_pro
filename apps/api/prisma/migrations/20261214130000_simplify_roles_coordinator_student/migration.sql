-- Permanently simplify RoleCode enum to DEPARTMENT_COORDINATOR and STUDENT only,
-- removing SUPER_ADMIN, COLLEGE_ADMIN, HOD, FACULTY, and AUDITOR roles and exclusive users safely.

-- 1. Strip removed roles from existing announcement target_roles arrays
UPDATE "announcements"
SET "target_roles" = COALESCE(
  ARRAY(
    SELECT DISTINCT elem::"RoleCode"
    FROM unnest("target_roles"::text[]) AS elem
    WHERE elem IN ('DEPARTMENT_COORDINATOR', 'STUDENT')
  ),
  '{}'::"RoleCode"[]
);

-- 2. Re-attribute restrictive FKs and delete exclusive users / role mappings for removed roles
DO $$
DECLARE
  v_coord_id uuid;
  v_removed_ids uuid[];
BEGIN
  SELECT u.id INTO v_coord_id
  FROM "users" u
  JOIN "user_roles" ur ON ur.user_id = u.id
  JOIN "roles" r ON r.id = ur.role_id
  WHERE r.code::text = 'DEPARTMENT_COORDINATOR' AND u.deleted_at IS NULL
  ORDER BY u.created_at ASC
  LIMIT 1;

  SELECT ARRAY_AGG(u.id) INTO v_removed_ids
  FROM "users" u
  WHERE EXISTS (
    SELECT 1 FROM "user_roles" ur
    JOIN "roles" r ON r.id = ur.role_id
    WHERE ur.user_id = u.id
      AND r.code::text IN ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'HOD', 'FACULTY', 'AUDITOR')
  )
  AND NOT EXISTS (
    SELECT 1 FROM "user_roles" ur
    JOIN "roles" r ON r.id = ur.role_id
    WHERE ur.user_id = u.id
      AND r.code::text IN ('DEPARTMENT_COORDINATOR', 'STUDENT')
  );

  DELETE FROM "user_roles"
  WHERE "role_id" IN (
    SELECT id FROM "roles" WHERE code::text IN ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'HOD', 'FACULTY', 'AUDITOR')
  );

  DELETE FROM "role_permissions"
  WHERE "role_id" IN (
    SELECT id FROM "roles" WHERE code::text IN ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'HOD', 'FACULTY', 'AUDITOR')
  );

  DELETE FROM "roles"
  WHERE code::text IN ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'HOD', 'FACULTY', 'AUDITOR');

  IF v_removed_ids IS NOT NULL AND array_length(v_removed_ids, 1) > 0 THEN
    UPDATE "departments" SET "hod_user_id" = NULL WHERE "hod_user_id" = ANY(v_removed_ids);
    UPDATE "audit_logs" SET "actor_id" = NULL WHERE "actor_id" = ANY(v_removed_ids);
    UPDATE "security_events" SET "user_id" = NULL WHERE "user_id" = ANY(v_removed_ids);
    UPDATE "certificates" SET "verified_by" = NULL WHERE "verified_by" = ANY(v_removed_ids);
    UPDATE "user_roles" SET "assigned_by" = NULL WHERE "assigned_by" = ANY(v_removed_ids);

    IF v_coord_id IS NOT NULL THEN
      UPDATE "coordinator_assignments" SET "assigned_by" = v_coord_id WHERE "assigned_by" = ANY(v_removed_ids);
      UPDATE "announcements" SET "created_by" = v_coord_id WHERE "created_by" = ANY(v_removed_ids);
      UPDATE "report_jobs" SET "requested_by" = v_coord_id WHERE "requested_by" = ANY(v_removed_ids);
      UPDATE "export_logs" SET "exported_by" = v_coord_id WHERE "exported_by" = ANY(v_removed_ids);
      UPDATE "achievement_reviews" SET "reviewer_id" = v_coord_id WHERE "reviewer_id" = ANY(v_removed_ids);
      UPDATE "achievement_status_history" SET "changed_by" = v_coord_id WHERE "changed_by" = ANY(v_removed_ids);
      UPDATE "student_status_history" SET "changed_by" = v_coord_id WHERE "changed_by" = ANY(v_removed_ids);
      UPDATE "certificates" SET "uploaded_by" = v_coord_id WHERE "uploaded_by" = ANY(v_removed_ids);
    END IF;

    DELETE FROM "faculty_profiles" WHERE "user_id" = ANY(v_removed_ids);
    DELETE FROM "users" WHERE "id" = ANY(v_removed_ids);
  END IF;
END $$;

-- 3. Replace PostgreSQL RoleCode enum with DEPARTMENT_COORDINATOR and STUDENT only
CREATE TYPE "RoleCode_new" AS ENUM ('DEPARTMENT_COORDINATOR', 'STUDENT');
ALTER TABLE "roles" ALTER COLUMN "code" TYPE "RoleCode_new" USING ("code"::text::"RoleCode_new");
ALTER TABLE "announcements" ALTER COLUMN "target_roles" TYPE "RoleCode_new"[] USING ("target_roles"::text[]::"RoleCode_new"[]);
ALTER TYPE "RoleCode" RENAME TO "RoleCode_old";
ALTER TYPE "RoleCode_new" RENAME TO "RoleCode";
DROP TYPE "RoleCode_old";
