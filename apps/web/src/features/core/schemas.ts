import { EnrollmentStatus, RoleCode, SemesterStatus, StudentStatus } from '@cms/shared';
import { z } from 'zod';
import { STRONG_PASSWORD_MESSAGE, STRONG_PASSWORD_REGEX } from '@/features/auth/schemas';

export const createUserSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(255),
  fullName: z.string().trim().min(2, 'Full name is required').max(160),
  phone: z.string().trim().max(32).optional(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
  roles: z.array(z.nativeEnum(RoleCode)).min(1, 'Assign at least one role'),
});

export type CreateUserFormValues = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(160),
  phone: z.string().trim().max(32).optional(),
});

export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;

export const createCampusSchema = z.object({
  code: z.string().trim().min(2, 'Code must be 2–32 chars').max(32),
  name: z.string().trim().min(2, 'Campus name is required').max(160),
  address: z.string().trim().max(500).optional(),
});

export type CreateCampusFormValues = z.infer<typeof createCampusSchema>;

export const createDepartmentSchema = z.object({
  campusId: z.string().uuid('Select a valid campus'),
  code: z.string().trim().min(2, 'Code must be 2–32 chars').max(32),
  name: z.string().trim().min(2, 'Department name is required').max(160),
  hodUserId: z.string().optional(),
});

export type CreateDepartmentFormValues = z.infer<typeof createDepartmentSchema>;

export const createProgramSchema = z.object({
  departmentId: z.string().uuid('Select a department'),
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(160),
  durationYears: z.coerce.number().int().min(1).max(8),
});

export type CreateProgramFormValues = z.infer<typeof createProgramSchema>;

export const createBranchSchema = z.object({
  programId: z.string().uuid('Select a program'),
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(160),
});

export type CreateBranchFormValues = z.infer<typeof createBranchSchema>;

export const createAcademicYearSchema = z.object({
  label: z.string().trim().min(4).max(32),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  isCurrent: z.boolean(),
});

export type CreateAcademicYearFormValues = z.infer<typeof createAcademicYearSchema>;

export const createSectionSchema = z.object({
  branchId: z.string().uuid('Select a branch'),
  academicYearId: z.string().uuid('Select an academic year'),
  name: z.string().trim().min(1, 'Section name is required').max(32),
  capacity: z.union([z.coerce.number().int().min(1).max(500), z.literal('')]).optional(),
});

export type CreateSectionFormValues = z.infer<typeof createSectionSchema>;

export const createSemesterSchema = z.object({
  academicYearId: z.string().uuid('Select an academic year'),
  number: z.coerce.number().int().min(1).max(12),
  name: z.string().trim().min(2).max(64),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  submissionDeadline: z.string().optional(),
  allowLateSubmissions: z.boolean(),
  lateSubmissionUntil: z.string().optional(),
  status: z.nativeEnum(SemesterStatus),
});

export type CreateSemesterFormValues = z.infer<typeof createSemesterSchema>;

export const updateSemesterPolicySchema = z.object({
  name: z.string().trim().min(2).max(64),
  submissionDeadline: z.string().optional(),
  allowLateSubmissions: z.boolean(),
  lateSubmissionUntil: z.string().optional(),
  status: z.nativeEnum(SemesterStatus),
});

export type UpdateSemesterPolicyFormValues = z.infer<typeof updateSemesterPolicySchema>;

export const createCoordinatorAssignmentSchema = z.object({
  coordinatorUserId: z.string().uuid('Select a coordinator user'),
  departmentId: z.string().uuid('Select a department'),
  branchId: z.string().optional(),
  academicYearId: z.string().optional(),
  sectionId: z.string().optional(),
});

export type CreateCoordinatorAssignmentFormValues = z.infer<typeof createCoordinatorAssignmentSchema>;

export const createStudentSchema = z.object({
  email: z.string().trim().email('Valid email required').max(255),
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(32).optional(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE),
  enrollmentNumber: z.string().trim().min(3, 'Enrollment number required').max(64),
  rollNumber: z.string().trim().max(64).optional(),
  admissionYear: z.coerce.number().int().min(1980).max(2100),
  branchId: z.string().uuid('Select a branch'),
  academicYearId: z.string().uuid('Select an academic year'),
  sectionId: z.string().uuid('Select a section'),
  semesterId: z.string().uuid('Select a semester'),
  guardianName: z.string().trim().max(160).optional(),
  guardianPhone: z.string().trim().max(32).optional(),
});

export type CreateStudentFormValues = z.infer<typeof createStudentSchema>;

export const updateStudentAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(32).optional(),
  rollNumber: z.string().trim().max(64).optional(),
  guardianName: z.string().trim().max(160).optional(),
  guardianPhone: z.string().trim().max(32).optional(),
  address: z.string().trim().max(500).optional(),
});

export type UpdateStudentAdminFormValues = z.infer<typeof updateStudentAdminSchema>;

export const promoteStudentSchema = z.object({
  branchId: z.string().uuid('Select a branch'),
  academicYearId: z.string().uuid('Select an academic year'),
  sectionId: z.string().uuid('Select a section'),
  semesterId: z.string().uuid('Select a semester'),
  previousEnrollmentOutcome: z.nativeEnum(EnrollmentStatus),
});

export type PromoteStudentFormValues = z.infer<typeof promoteStudentSchema>;

export const updateStudentStatusSchema = z.object({
  status: z.nativeEnum(StudentStatus),
  reason: z.string().trim().max(500).optional(),
});

export type UpdateStudentStatusFormValues = z.infer<typeof updateStudentStatusSchema>;

export const studentSelfContactSchema = z.object({
  phone: z.string().trim().max(32).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => !val || /^https?:\/\//i.test(val), 'Enter a valid http(s) URL')
    .optional(),
});

export type StudentSelfContactFormValues = z.infer<typeof studentSelfContactSchema>;
