'use client';

import type { RoleCode, SemesterStatus, StudentStatus } from '@cms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { academicApi, coordinatorsApi, studentsApi, usersApi } from '@/features/core/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

export const CORE_QUERY_KEYS = {
  users: (params: Record<string, unknown>) => ['users', params] as const,
  campuses: (params: Record<string, unknown>) => ['academic', 'campuses', params] as const,
  departments: (params: Record<string, unknown>) => ['academic', 'departments', params] as const,
  departmentStats: (id: string) => ['academic', 'departments', id, 'statistics'] as const,
  programs: (params: Record<string, unknown>) => ['academic', 'programs', params] as const,
  branches: (params: Record<string, unknown>) => ['academic', 'branches', params] as const,
  academicYears: (params: Record<string, unknown>) => ['academic', 'years', params] as const,
  sections: (params: Record<string, unknown>) => ['academic', 'sections', params] as const,
  semesters: (params: Record<string, unknown>) => ['academic', 'semesters', params] as const,
  coordinatorAssignments: (params: Record<string, unknown>) =>
    ['coordinators', 'assignments', params] as const,
  coordinatorWorkload: (deptId?: string) => ['coordinators', 'workload', deptId ?? 'all'] as const,
  students: (params: Record<string, unknown>) => ['students', params] as const,
  studentCredentials: (params: Record<string, unknown>) => ['students', 'credentials', params] as const,
  studentDetail: (id: string) => ['students', 'detail', id] as const,
  studentMe: ['students', 'me'] as const,
};

// ---------------- Users ----------------

export function useUsersQuery(
  params: {
    page?: number;
    limit?: number;
    search?: string;
    roleCode?: RoleCode;
    isActive?: boolean;
    sortBy?: 'createdAt' | 'fullName' | 'email';
    sortOrder?: 'asc' | 'desc';
  },
  enabled = true,
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.users(params),
    queryFn: () => usersApi.list(params),
    enabled,
  });
}

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: usersApi.create,
    onSuccess: () => {
      toast.success('User created');
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error('Unable to create user', getFriendlyErrorMessage(err)),
  });
}

export function useUpdateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { fullName?: string; phone?: string } }) =>
      usersApi.update(id, payload),
    onSuccess: () => {
      toast.success('User updated');
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error('Unable to update user', getFriendlyErrorMessage(err)),
  });
}

export function useAssignUserRolesMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, roles }: { id: string; roles: RoleCode[] }) => usersApi.assignRoles(id, roles),
    onSuccess: () => {
      toast.success('User roles updated');
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error('Unable to update roles', getFriendlyErrorMessage(err)),
  });
}

export function useUpdateUserStatusMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive, reason }: { id: string; isActive: boolean; reason?: string }) =>
      usersApi.updateStatus(id, isActive, reason),
    onSuccess: (_data, vars) => {
      toast.success(vars.isActive ? 'User activated' : 'User deactivated');
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error('Unable to update user status', getFriendlyErrorMessage(err)),
  });
}

export function useAdminResetUserPasswordMutation() {
  return useMutation({
    mutationFn: ({ id, temporaryPassword }: { id: string; temporaryPassword?: string }) =>
      usersApi.resetPassword(id, temporaryPassword),
    onSuccess: (res) => toast.success('Password reset processed', res.message),
    onError: (err) => toast.error('Unable to reset password', getFriendlyErrorMessage(err)),
  });
}

export function useDeleteUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: usersApi.deleteUser,
    onSuccess: () => {
      toast.success('User archived');
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error('Unable to archive user', getFriendlyErrorMessage(err)),
  });
}

// ---------------- Academic & Departments ----------------

export function useCampusesQuery(params: { page?: number; limit?: number; search?: string } = {}) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.campuses(params),
    queryFn: () => academicApi.listCampuses(params),
  });
}

export function useDepartmentsQuery(
  params: { page?: number; limit?: number; search?: string; campusId?: string; isActive?: boolean } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.departments(params),
    queryFn: () => academicApi.listDepartments(params),
  });
}

export function useDepartmentStatsQuery(id: string | null) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.departmentStats(id ?? 'none'),
    queryFn: () => academicApi.getDepartmentStatistics(id as string),
    enabled: Boolean(id),
  });
}

export function useProgramsQuery(
  params: { page?: number; limit?: number; search?: string; departmentId?: string } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.programs(params),
    queryFn: () => academicApi.listPrograms(params),
  });
}

export function useBranchesQuery(
  params: {
    page?: number;
    limit?: number;
    search?: string;
    departmentId?: string;
    programId?: string;
  } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.branches(params),
    queryFn: () => academicApi.listBranches(params),
  });
}

export function useAcademicYearsQuery(
  params: { page?: number; limit?: number; search?: string } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.academicYears(params),
    queryFn: () => academicApi.listAcademicYears(params),
  });
}

export function useSectionsQuery(
  params: { page?: number; limit?: number; search?: string; branchId?: string; academicYearId?: string } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.sections(params),
    queryFn: () => academicApi.listSections(params),
  });
}

export function useSemestersQuery(
  params: { page?: number; limit?: number; academicYearId?: string; status?: SemesterStatus } = {},
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.semesters(params),
    queryFn: () => academicApi.listSemesters(params),
  });
}

export function useAcademicMutations() {
  const qc = useQueryClient();
  const invalidateAcademic = () => qc.invalidateQueries({ queryKey: ['academic'] });

  return {
    createCampus: useMutation({
      mutationFn: academicApi.createCampus,
      onSuccess: () => {
        toast.success('Campus created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create campus', getFriendlyErrorMessage(err)),
    }),
    createDepartment: useMutation({
      mutationFn: academicApi.createDepartment,
      onSuccess: () => {
        toast.success('Department created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create department', getFriendlyErrorMessage(err)),
    }),
    updateDepartment: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: { name?: string; isActive?: boolean } }) =>
        academicApi.updateDepartment(id, payload),
      onSuccess: () => {
        toast.success('Department updated');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to update department', getFriendlyErrorMessage(err)),
    }),
    assignHod: useMutation({
      mutationFn: ({ id, hodUserId }: { id: string; hodUserId: string | null }) =>
        academicApi.assignHod(id, hodUserId),
      onSuccess: () => {
        toast.success('Department HOD updated');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to assign HOD', getFriendlyErrorMessage(err)),
    }),
    createProgram: useMutation({
      mutationFn: academicApi.createProgram,
      onSuccess: () => {
        toast.success('Program created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create program', getFriendlyErrorMessage(err)),
    }),
    createBranch: useMutation({
      mutationFn: academicApi.createBranch,
      onSuccess: () => {
        toast.success('Branch created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create branch', getFriendlyErrorMessage(err)),
    }),
    createAcademicYear: useMutation({
      mutationFn: academicApi.createAcademicYear,
      onSuccess: () => {
        toast.success('Academic year created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create academic year', getFriendlyErrorMessage(err)),
    }),
    createSection: useMutation({
      mutationFn: academicApi.createSection,
      onSuccess: () => {
        toast.success('Section created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create section', getFriendlyErrorMessage(err)),
    }),
    createSemester: useMutation({
      mutationFn: academicApi.createSemester,
      onSuccess: () => {
        toast.success('Semester created');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to create semester', getFriendlyErrorMessage(err)),
    }),
    updateSemesterPolicy: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof academicApi.updateSemesterPolicy>[1];
      }) => academicApi.updateSemesterPolicy(id, payload),
      onSuccess: () => {
        toast.success('Semester policy updated');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to update semester', getFriendlyErrorMessage(err)),
    }),
    closeSemester: useMutation({
      mutationFn: academicApi.closeSemester,
      onSuccess: () => {
        toast.success('Semester closed', 'New achievement submissions for this semester are now locked.');
        void invalidateAcademic();
      },
      onError: (err) => toast.error('Unable to close semester', getFriendlyErrorMessage(err)),
    }),
  };
}

// ---------------- Coordinators ----------------

export function useCoordinatorAssignmentsQuery(
  params: { page?: number; limit?: number; departmentId?: string; isActive?: boolean } = {},
  enabled = true,
) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.coordinatorAssignments(params),
    queryFn: () => coordinatorsApi.listAssignments(params),
    enabled,
  });
}

export function useCoordinatorWorkloadQuery(departmentId?: string, enabled = true) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.coordinatorWorkload(departmentId),
    queryFn: () => coordinatorsApi.getWorkload(departmentId),
    enabled,
  });
}

export function useCoordinatorMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['coordinators'] });

  return {
    createAssignment: useMutation({
      mutationFn: coordinatorsApi.createAssignment,
      onSuccess: () => {
        toast.success('Coordinator scope assigned');
        void invalidate();
      },
      onError: (err) => toast.error('Unable to assign coordinator', getFriendlyErrorMessage(err)),
    }),
    deactivateAssignment: useMutation({
      mutationFn: coordinatorsApi.deactivateAssignment,
      onSuccess: () => {
        toast.success('Coordinator assignment deactivated');
        void invalidate();
      },
      onError: (err) => toast.error('Unable to deactivate assignment', getFriendlyErrorMessage(err)),
    }),
  };
}

// ---------------- Students & Bulk Import ----------------

export function useStudentsQuery(params: {
  page?: number;
  limit?: number;
  search?: string;
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  semesterId?: string;
  status?: StudentStatus;
  sortBy?: 'createdAt' | 'enrollmentNumber' | 'admissionYear';
  sortOrder?: 'asc' | 'desc';
}) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.students(params),
    queryFn: () => studentsApi.list(params),
  });
}

export function useStudentDetailQuery(id: string) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.studentDetail(id),
    queryFn: () => studentsApi.getById(id),
    enabled: Boolean(id),
  });
}

export function useStudentCredentialsQuery(params: {
  page?: number;
  limit?: number;
  search?: string;
  semesterId?: string;
  credentialStatus?: 'ALL' | 'PENDING' | 'GENERATED' | 'EMAILED' | 'ACTIVATED';
  sortOrder?: 'asc' | 'desc';
}) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.studentCredentials(params),
    queryFn: () => studentsApi.listCredentials(params),
  });
}

export function useMyStudentProfileQuery(enabled = true) {
  return useQuery({
    queryKey: CORE_QUERY_KEYS.studentMe,
    queryFn: () => studentsApi.getMe(),
    enabled,
  });
}

export function useStudentMutations(studentId?: string) {
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);

  const invalidateStudents = () => {
    void qc.invalidateQueries({ queryKey: ['students'] });
    if (studentId) {
      void qc.invalidateQueries({ queryKey: CORE_QUERY_KEYS.studentDetail(studentId) });
    }
  };

  return {
    createStudent: useMutation({
      mutationFn: studentsApi.create,
      onSuccess: () => {
        toast.success('Student profile created');
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to create student', getFriendlyErrorMessage(err)),
    }),
    updateStudent: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof studentsApi.update>[1] }) =>
        studentsApi.update(id, payload),
      onSuccess: () => {
        toast.success('Student profile updated');
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to update student', getFriendlyErrorMessage(err)),
    }),
    promoteEnrollment: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof studentsApi.promoteEnrollment>[1];
      }) => studentsApi.promoteEnrollment(id, payload),
      onSuccess: () => {
        toast.success('Academic enrollment updated');
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to promote enrollment', getFriendlyErrorMessage(err)),
    }),
    updateStatus: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof studentsApi.updateStatus>[1];
      }) => studentsApi.updateStatus(id, payload),
      onSuccess: () => {
        toast.success('Student status updated');
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to update student status', getFriendlyErrorMessage(err)),
    }),
    archiveStudent: useMutation({
      mutationFn: studentsApi.archive,
      onSuccess: () => {
        toast.success('Student archived');
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to archive student', getFriendlyErrorMessage(err)),
    }),
    updateSelfContact: useMutation({
      mutationFn: studentsApi.updateSelfContact,
      onSuccess: (updated) => {
        toast.success('Contact details updated');
        void qc.invalidateQueries({ queryKey: CORE_QUERY_KEYS.studentMe });
        if (user) {
          setUser({ ...user, phone: updated.phone, avatarUrl: updated.avatarUrl });
        }
      },
      onError: (err) => toast.error('Unable to update contact details', getFriendlyErrorMessage(err)),
    }),
    previewBulkImport: useMutation({
      mutationFn: studentsApi.previewBulkImport,
      onError: (err) => toast.error('Bulk import validation failed', getFriendlyErrorMessage(err)),
    }),
    commitBulkImport: useMutation({
      mutationFn: ({
        file,
        options,
      }: {
        file: File;
        options: { defaultPassword?: string; sendPasswordResetEmails?: boolean };
      }) => studentsApi.commitBulkImport(file, options),
      onSuccess: (res) => {
        toast.success('Bulk import committed', `${res.importedCount} student records created.`);
        invalidateStudents();
      },
      onError: (err) => toast.error('Bulk import commit failed', getFriendlyErrorMessage(err)),
    }),
    issueCredentials: useMutation({
      mutationFn: studentsApi.issueCredentials,
      onSuccess: (res) => {
        if (res.issuedCount > 0) {
          toast.success(
            'Credentials assigned',
            `Generated username & password for ${res.issuedCount} student(s).`,
          );
        } else {
          toast.info(
            'No new credentials needed',
            'All matching active students already have issued credentials.',
          );
        }
        invalidateStudents();
      },
      onError: (err) => toast.error('Unable to issue credentials', getFriendlyErrorMessage(err)),
    }),
    sendCredentialEmails: useMutation({
      mutationFn: studentsApi.sendCredentialEmails,
      onSuccess: (res) => {
        if (res.sentCount > 0 && res.failedCount === 0) {
          toast.success(
            'Credential emails sent',
            `Emailed login details & instructions to ${res.sentCount} student(s).`,
          );
        } else if (res.sentCount > 0) {
          toast.warning(
            'Partially delivered',
            `Sent ${res.sentCount} email(s), ${res.failedCount} failed.`,
          );
        } else if (res.skippedNoCredentialsCount > 0) {
          toast.warning(
            'Generate credentials first',
            `${res.skippedNoCredentialsCount} student(s) do not have an issued password yet.`,
          );
        } else {
          toast.info('No eligible emails', 'No matching students required email delivery.');
        }
        invalidateStudents();
      },
      onError: (err) => toast.error('Email delivery failed', getFriendlyErrorMessage(err)),
    }),
  };
}
