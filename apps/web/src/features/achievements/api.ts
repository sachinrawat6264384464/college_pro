import type {
  AchievementLevel,
  CertificateVerificationStatus,
  PaginationMeta,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';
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

export interface AchievementCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requiresCertificate: boolean;
  maxPoints: number | null;
  isActive: boolean;
}

export interface AchievementCatalogItem {
  id: string;
  title: string;
  organizerName: string;
  level: AchievementLevel;
  eventDate: string;
  description: string | null;
  category: { id: string; code: string; name: string };
}

export interface SafeCertificateItem {
  id: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  sha256Hash: string;
  verificationStatus: CertificateVerificationStatus;
  duplicateWarning: boolean;
  verifiedAt: string | null;
  archivedAt?: string | null;
  createdAt: string;
  duplicateMatchCount?: number;
}

export interface SignedCertificateAccess {
  certificateId: string;
  submissionId: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  verificationStatus: CertificateVerificationStatus;
  duplicateWarning: boolean;
  mode: 'preview' | 'download';
  expiresInSeconds: number;
  expiresAt: string;
  url: string;
}

export interface CertificateDuplicateMatchesResponse {
  certificateId: string;
  sha256Hash: string;
  duplicateWarning: boolean;
  totalMatches: number;
  matches: Array<{
    id: string;
    submissionId: string;
    originalFilename: string;
    verificationStatus: CertificateVerificationStatus;
    createdAt: string;
    submission: {
      id: string;
      eventName: string;
      organizerName: string;
      status: SubmissionStatus;
      submittedAt: string | null;
      student: {
        id: string;
        enrollmentNumber: string;
        user: { fullName: string };
      } | null;
    };
  }>;
}

export interface SubmissionReviewItem {
  id: string;
  previousStatus: SubmissionStatus;
  newStatus: SubmissionStatus;
  remarks: string | null;
  isAdminOverride: boolean;
  overrideReason: string | null;
  reviewedAt: string;
  reviewer: { id: string; fullName: string; email: string };
}

export interface SubmissionStatusHistoryItem {
  id: string;
  previousStatus: SubmissionStatus | null;
  newStatus: SubmissionStatus;
  reason: string | null;
  createdAt: string;
  changedByUser: { id: string; fullName: string; email: string } | null;
}

export interface SubmissionListItem {
  id: string;
  eventName: string;
  organizerName: string;
  level: AchievementLevel;
  achievementDate: string;
  positionOrAward: string | null;
  description: string | null;
  status: SubmissionStatus;
  isLate: boolean;
  submissionVersion: number;
  submittedAt: string | null;
  lastReviewedAt: string | null;
  createdAt: string;
  student: {
    id: string;
    enrollmentNumber: string;
    user: { id: string; fullName: string; email: string };
  };
  category: {
    id: string;
    code: string;
    name: string;
    requiresCertificate: boolean;
    maxPoints: number | null;
  };
  semester: {
    id: string;
    number: number;
    name: string;
    status: SemesterStatus;
    submissionDeadline: string | null;
    allowLateSubmissions: boolean;
    lateSubmissionUntil: string | null;
  };
  enrollment: {
    id: string;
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
  };
  _count: { certificates: number; reviews: number };
}

export interface SubmissionDetail extends SubmissionListItem {
  achievement: {
    id: string;
    title: string;
    organizerName: string;
    level: AchievementLevel;
    eventDate: string;
  } | null;
  certificates: SafeCertificateItem[];
  reviews: SubmissionReviewItem[];
  statusHistory: SubmissionStatusHistoryItem[];
}

export interface SubmissionQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: SubmissionStatus;
  categoryId?: string;
  semesterId?: string;
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  isLate?: boolean;
  sortBy?: 'createdAt' | 'submittedAt' | 'achievementDate' | 'status';
  sortOrder?: 'asc' | 'desc';
}

export const achievementsApi = {
  async listCategories(params: {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
  } = {}): Promise<ListResult<AchievementCategoryItem>> {
    const res = await apiFetch<AchievementCategoryItem[]>(
      `/achievement-categories${toQueryString(params)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createCategory(payload: {
    code: string;
    name: string;
    description?: string;
    requiresCertificate: boolean;
    maxPoints?: number;
  }): Promise<AchievementCategoryItem> {
    const res = await apiFetch<AchievementCategoryItem>('/achievement-categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async updateCategory(
    id: string,
    payload: {
      name?: string;
      description?: string;
      requiresCertificate?: boolean;
      maxPoints?: number;
      isActive?: boolean;
    },
  ): Promise<AchievementCategoryItem> {
    const res = await apiFetch<AchievementCategoryItem>(`/achievement-categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async deleteCategory(id: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/achievement-categories/${id}`, {
      method: 'DELETE',
    });
    return res.data;
  },

  async listCatalog(params: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    level?: AchievementLevel;
  } = {}): Promise<ListResult<AchievementCatalogItem>> {
    const res = await apiFetch<AchievementCatalogItem[]>(
      `/achievements${toQueryString(params)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async createCatalog(payload: {
    categoryId: string;
    title: string;
    organizerName: string;
    level: AchievementLevel;
    eventDate: string;
    description?: string;
  }): Promise<AchievementCatalogItem> {
    const res = await apiFetch<AchievementCatalogItem>('/achievements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async listMySubmissions(params: SubmissionQueryParams = {}): Promise<ListResult<SubmissionListItem>> {
    const res = await apiFetch<SubmissionListItem[]>(
      `/submissions/my${toQueryString(params as Record<string, string | number | boolean | undefined>)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async listSubmissions(params: SubmissionQueryParams = {}): Promise<ListResult<SubmissionListItem>> {
    const res = await apiFetch<SubmissionListItem[]>(
      `/submissions${toQueryString(params as Record<string, string | number | boolean | undefined>)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getSubmissionById(id: string): Promise<SubmissionDetail> {
    const res = await apiFetch<SubmissionDetail>(`/submissions/${id}`);
    return res.data;
  },

  async createSubmission(payload: {
    categoryId: string;
    achievementId?: string;
    eventName: string;
    organizerName: string;
    level: AchievementLevel;
    achievementDate: string;
    positionOrAward?: string;
    description?: string;
    submitNow?: boolean;
  }): Promise<SubmissionDetail> {
    const res = await apiFetch<SubmissionDetail>('/submissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async updateSubmission(
    id: string,
    payload: {
      categoryId?: string;
      eventName?: string;
      organizerName?: string;
      level?: AchievementLevel;
      achievementDate?: string;
      positionOrAward?: string;
      description?: string;
    },
  ): Promise<SubmissionDetail> {
    const res = await apiFetch<SubmissionDetail>(`/submissions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async submitSubmission(id: string): Promise<SubmissionDetail> {
    const res = await apiFetch<SubmissionDetail>(`/submissions/${id}/submit`, {
      method: 'POST',
    });
    return res.data;
  },

  async deleteSubmission(id: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/submissions/${id}`, {
      method: 'DELETE',
    });
    return res.data;
  },
};

export const certificatesApi = {
  async uploadForSubmission(submissionId: string, file: File): Promise<SafeCertificateItem> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch<SafeCertificateItem>(
      `/submissions/${submissionId}/certificates`,
      {
        method: 'POST',
        body: formData,
      },
    );
    return res.data;
  },

  async replaceCertificate(certificateId: string, file: File): Promise<SafeCertificateItem> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch<SafeCertificateItem>(`/certificates/${certificateId}/replace`, {
      method: 'POST',
      body: formData,
    });
    return res.data;
  },

  async getSignedAccessUrl(
    certificateId: string,
    mode: 'preview' | 'download',
  ): Promise<SignedCertificateAccess> {
    const res = await apiFetch<SignedCertificateAccess>(
      `/certificates/${certificateId}/download?mode=${mode}`,
    );
    return res.data;
  },

  async getDuplicateMatches(certificateId: string): Promise<CertificateDuplicateMatchesResponse> {
    const res = await apiFetch<CertificateDuplicateMatchesResponse>(
      `/certificates/${certificateId}/duplicates`,
    );
    return res.data;
  },

  async deleteDraftCertificate(certificateId: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/certificates/${certificateId}`, {
      method: 'DELETE',
    });
    return res.data;
  },

  async archiveCertificate(
    certificateId: string,
    reason?: string,
  ): Promise<SafeCertificateItem> {
    const res = await apiFetch<SafeCertificateItem>(`/certificates/${certificateId}/archive`, {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    });
    return res.data;
  },
};
