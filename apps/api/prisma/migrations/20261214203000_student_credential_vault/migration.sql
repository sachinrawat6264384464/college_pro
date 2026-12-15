-- AlterTable
ALTER TABLE "student_profiles"
ADD COLUMN "issued_password_enc" TEXT,
ADD COLUMN "credentials_issued_at" TIMESTAMP(3),
ADD COLUMN "credentials_sent_at" TIMESTAMP(3),
ADD COLUMN "credentials_activated_at" TIMESTAMP(3);
