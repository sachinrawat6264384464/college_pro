import type {
  EnrollmentStatus,
  PaginationMeta,
  RoleCode,
  SemesterStatus,
  StudentStatus,
} from '@cms/shared';
import type {
  CoordinatorAssignmentItem,
  CoordinatorWorkloadItem,
  DepartmentListItem,
  DepartmentStatisticsData,
  SemesterListItem,
} from '@/features/dashboard/api';
import { apiFetch } from '@/lib/api-client';

export interface ListResult<T> {
  items: T[];
  meta: PaginationMeta;
}

function buildMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 10, total: count, totalPages: 1 };
}

function toQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

export interface UserRecord {
  id: string;
  institutionId: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: RoleCode[];
}

export interface CampusItem {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isActive: boolean;
}

export interface ProgramItem {
  id: string;
  code: string;
  name: string;
  durationYears: number;
  isActive: boolean;
  department: { id: string; code: string; name: string };
}

export interface BranchItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  program: { id: string; code: string; name: string; departmentId: string };
}

export interface AcademicYearItem {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isActive: boolean;
}

export interface SectionItem {
  id: string;
  name: string;
  capacity: number | null;
  isActive: boolean;
  branch: { id: string; code: string; name: string };
  academicYear: { id: string; label: string };
}

export type StudentCredentialStatus = 'PENDING' | 'GENERATED' | 'EMAILED' | 'ACTIVATED';

export interface StudentRecord {
  id: string;
  enrollmentNumber: string;
  loginUsername?: string;
  hasIssuedPassword?: boolean;
  credentialStatus?: StudentCredentialStatus;
  issuedPassword?: string | null;
  credentialsIssuedAt?: string | null;
  credentialsSentAt?: string | null;
  credentialsActivatedAt?: string | null;
  rollNumber: string | null;
  admissionYear: number;
  status: StudentStatus;
  dateOfBirth?: string | null;
  gender?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  address?: string | null;
  user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    avatarUrl?: string | null;
    isActive: boolean;
    lastLoginAt?: string | null;
  };
  enrollments: Array<{
    id: string;
    status: EnrollmentStatus;
    enrolledAt?: string;
    branch: {
      id: string;
      code: string;
      name: string;
      program: {
        id: string;
        code: string;
        name: string;
        department: { id: string; code: string; name: string };
      };
    };
    academicYear: { id: string; label: string };
    section: { id: string; name: string };
    semester: { id: string; number: number; name: string } | null;
  }>;
  statusHistory?: Array<{
    id: string;
    previousStatus: StudentStatus | null;
    newStatus: StudentStatus;
    reason: string | null;
    changedBy: string | null;
    createdAt: string;
  }>;
}

export interface BulkImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface BulkImportPreviewRow {
  rowNumber: number;
  enrollmentNumber: string;
  fullName: string;
  email: string;
  admissionYear: number;
  branchCode: string;
  academicYearLabel: string;
  sectionName: string;
  semesterNumber: number;
}

export interface BulkImportPreviewResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  canCommit: boolean;
  errors: BulkImportRowError[];
  validRows: BulkImportPreviewRow[];
}

export interface BulkImportCommitResult {
  importedCount: number;
  filename: string;
  activationEmailsSent: boolean;
}

export const usersApi = {
  async list(params: {
    page?: number;
    limit?: number;
    search?: string;
    roleCode?: RoleCode;
    isActive?: boolean;
    sortBy?: 'createdAt' | 'fullName' | 'email';
    sortOrder?: 'asc' | 'desc';
  }): Promise<ListResult<UserRecord>> {
    const res = await apiFetch<UserRecord[]>(`/users${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async create(payload: {
    email: string;
    fullName: string;
    phone?: string;
    password: string;
    roles: RoleCode[];
  }): Promise<UserRecord> {
    const res = await apiFetch<UserRecord>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async update(id: string, payload: { fullName?: string; phone?: string }): Promise<UserRecord> {
    const res = await apiFetch<UserRecord>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async assignRoles(id: string, roles: RoleCode[]): Promise<UserRecord> {
    const res = await apiFetch<UserRecord>(`/users/${id}/roles`, {
      method: 'PATCH',
      body: JSON.stringify({ roles }),
    });
    return res.data;
  },

  async updateStatus(id: string, isActive: boolean, reason?: string): Promise<UserRecord> {
    const res = await apiFetch<UserRecord>(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, ...(reason ? { reason } : {}) }),
    });
    return res.data;
  },

  async resetPassword(id: string, temporaryPassword?: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify(temporaryPassword ? { temporaryPassword } : {}),
    });
    return res.data;
  },

  async deleteUser(id: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/users/${id}`, { method: 'DELETE' });
    return res.data;
  },
};

export const academicApi = {
  async listCampuses(params: { page?: number; limit?: number; search?: string } = {}) {
    const res = await apiFetch<CampusItem[]>(`/campuses${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createCampus(payload: { code: string; name: string; address?: string }) {
    const res = await apiFetch<CampusItem>('/campuses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listDepartments(params: {
    page?: number;
    limit?: number;
    search?: string;
    campusId?: string;
    isActive?: boolean;
  } = {}) {
    const res = await apiFetch<DepartmentListItem[]>(`/departments${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getDepartmentStatistics(id: string) {
    const res = await apiFetch<DepartmentStatisticsData>(`/departments/${id}/statistics`);
    return res.data;
  },

  async createDepartment(payload: {
    campusId: string;
    code: string;
    name: string;
    hodUserId?: string;
  }) {
    const res = await apiFetch<DepartmentListItem>('/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async updateDepartment(id: string, payload: { name?: string; isActive?: boolean }) {
    const res = await apiFetch<DepartmentListItem>(`/departments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async assignHod(id: string, hodUserId: string | null) {
    const res = await apiFetch<DepartmentListItem>(`/departments/${id}/hod`, {
      method: 'PATCH',
      body: JSON.stringify({ hodUserId }),
    });
    return res.data;
  },

  async listPrograms(params: {
    page?: number;
    limit?: number;
    search?: string;
    departmentId?: string;
  } = {}) {
    const res = await apiFetch<ProgramItem[]>(`/programs${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createProgram(payload: {
    departmentId: string;
    code: string;
    name: string;
    durationYears: number;
  }) {
    const res = await apiFetch<ProgramItem>('/programs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listBranches(params: {
    page?: number;
    limit?: number;
    search?: string;
    departmentId?: string;
    programId?: string;
  } = {}) {
    const res = await apiFetch<BranchItem[]>(`/branches${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createBranch(payload: { programId: string; code: string; name: string }) {
    const res = await apiFetch<BranchItem>('/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listAcademicYears(params: { page?: number; limit?: number; search?: string } = {}) {
    const res = await apiFetch<AcademicYearItem[]>(`/academic-years${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createAcademicYear(payload: {
    label: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  }) {
    const res = await apiFetch<AcademicYearItem>('/academic-years', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listSections(params: {
    page?: number;
    limit?: number;
    search?: string;
    branchId?: string;
    academicYearId?: string;
  } = {}) {
    const res = await apiFetch<SectionItem[]>(`/sections${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createSection(payload: {
    branchId: string;
    academicYearId: string;
    name: string;
    capacity?: number;
  }) {
    const res = await apiFetch<SectionItem>('/sections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listSemesters(params: {
    page?: number;
    limit?: number;
    academicYearId?: string;
    status?: SemesterStatus;
  } = {}) {
    const res = await apiFetch<SemesterListItem[]>(`/semesters${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createSemester(payload: {
    academicYearId: string;
    number: number;
    name: string;
    startDate: string;
    endDate: string;
    submissionDeadline?: string;
    allowLateSubmissions: boolean;
    lateSubmissionUntil?: string;
    status: SemesterStatus;
  }) {
    const res = await apiFetch<SemesterListItem>('/semesters', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async updateSemesterPolicy(
    id: string,
    payload: {
      name?: string;
      submissionDeadline?: string | null;
      allowLateSubmissions?: boolean;
      lateSubmissionUntil?: string | null;
      status?: SemesterStatus;
    },
  ) {
    const res = await apiFetch<SemesterListItem>(`/semesters/${id}/policy`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async closeSemester(id: string) {
    const res = await apiFetch<SemesterListItem>(`/semesters/${id}/close`, {
      method: 'PATCH',
    });
    return res.data;
  },
};

export const coordinatorsApi = {
  async listAssignments(params: {
    page?: number;
    limit?: number;
    departmentId?: string;
    isActive?: boolean;
  } = {}) {
    const res = await apiFetch<CoordinatorAssignmentItem[]>(
      `/coordinators/assignments${toQueryString(params)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createAssignment(payload: {
    coordinatorUserId: string;
    departmentId: string;
    branchId?: string;
    academicYearId?: string;
    sectionId?: string;
  }) {
    const res = await apiFetch<CoordinatorAssignmentItem>('/coordinators/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async deactivateAssignment(id: string) {
    const res = await apiFetch<CoordinatorAssignmentItem>(
      `/coordinators/assignments/${id}/deactivate`,
      { method: 'PATCH' },
    );
    return res.data;
  },

  async getWorkload(departmentId?: string) {
    const res = await apiFetch<CoordinatorWorkloadItem[]>(
      `/coordinators/workload${toQueryString({ departmentId })}`,
    );
    return res.data;
  },
};

export const studentsApi = {
  async list(params: {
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
    const res = await apiFetch<StudentRecord[]>(`/students${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getById(id: string) {
    const res = await apiFetch<StudentRecord>(`/students/${id}`);
    return res.data;
  },

  async getMe() {
    const res = await apiFetch<StudentRecord>('/students/me');
    return res.data;
  },

  async updateSelfContact(payload: { phone?: string; avatarUrl?: string }) {
    const res = await apiFetch<{
      id: string;
      email: string;
      fullName: string;
      phone: string | null;
      avatarUrl: string | null;
    }>('/students/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async create(payload: {
    email: string;
    fullName: string;
    phone?: string;
    password: string;
    enrollmentNumber: string;
    rollNumber?: string;
    admissionYear: number;
    branchId: string;
    academicYearId: string;
    sectionId: string;
    semesterId: string;
    guardianName?: string;
    guardianPhone?: string;
  }) {
    const res = await apiFetch<StudentRecord>('/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async update(
    id: string,
    payload: {
      fullName?: string;
      phone?: string;
      rollNumber?: string;
      guardianName?: string;
      guardianPhone?: string;
      address?: string;
    },
  ) {
    const res = await apiFetch<StudentRecord>(`/students/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async promoteEnrollment(
    id: string,
    payload: {
      branchId: string;
      academicYearId: string;
      sectionId: string;
      semesterId: string;
      previousEnrollmentOutcome: EnrollmentStatus;
    },
  ) {
    const res = await apiFetch<StudentRecord>(`/students/${id}/enrollments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async updateStatus(id: string, payload: { status: StudentStatus; reason?: string }) {
    const res = await apiFetch<StudentRecord>(`/students/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async archive(id: string) {
    const res = await apiFetch<{ message: string }>(`/students/${id}`, { method: 'DELETE' });
    return res.data;
  },

  async previewBulkImport(file: File): Promise<BulkImportPreviewResult> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch<BulkImportPreviewResult>('/students/bulk-import/preview', {
      method: 'POST',
      body: formData,
    });
    return res.data;
  },

  async commitBulkImport(
    file: File,
    options: { defaultPassword?: string; sendPasswordResetEmails?: boolean },
  ): Promise<BulkImportCommitResult> {
    const formData = new FormData();
    formData.append('file', file);
    if (options.defaultPassword?.trim()) {
      formData.append('defaultPassword', options.defaultPassword.trim());
    }
    if (options.sendPasswordResetEmails) {
      formData.append('sendPasswordResetEmails', 'true');
    }
    const res = await apiFetch<BulkImportCommitResult>('/students/bulk-import/commit', {
      method: 'POST',
      body: formData,
    });
    return res.data;
  },

  async listCredentials(params: {
    page?: number;
    limit?: number;
    search?: string;
    semesterId?: string;
    credentialStatus?: 'ALL' | StudentCredentialStatus;
    sortOrder?: 'asc' | 'desc';
  }) {
    const res = await apiFetch<{
      items: StudentRecord[];
      summary: {
        totalInScope: number;
        pendingCount: number;
        readyToEmailCount: number;
        emailedCount: number;
        activatedCount: number;
      };
    }>('/students/credentials' + toQueryString(params));
    return {
      items: Array.isArray(res.data?.items) ? res.data.items : [],
      summary: res.data?.summary ?? {
        totalInScope: 0,
        pendingCount: 0,
        readyToEmailCount: 0,
        emailedCount: 0,
        activatedCount: 0,
      },
      meta: res.meta ?? buildMeta(0),
    };
  },

  async issueCredentials(payload: {
    semesterId?: string;
    onlyMissing?: boolean;
    regenerateAll?: boolean;
    studentIds?: string[];
  }) {
    const res = await apiFetch<{
      totalInScope: number;
      issuedCount: number;
      skippedAlreadyIssuedCount: number;
      items: Array<{
        studentId: string;
        enrollmentNumber: string;
        loginUsername: string;
        fullName: string;
        email: string;
        issuedPassword: string;
        credentialsIssuedAt: string;
      }>;
    }>('/students/credentials/issue-bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async sendCredentialEmails(payload: {
    semesterId?: string;
    onlyUnsent?: boolean;
    studentIds?: string[];
  }) {
    const res = await apiFetch<{
      totalTargeted: number;
      sentCount: number;
      skippedNoCredentialsCount: number;
      failedCount: number;
      failures: Array<{ enrollmentNumber: string; email: string; reason: string }>;
    }>('/students/credentials/send-emails', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },
};
