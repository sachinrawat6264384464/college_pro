import type {
  AchievementLevel,
  PaginationMeta,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';
import type {
  SafeCertificateItem,
  SubmissionReviewItem,
  SubmissionStatusHistoryItem,
} from '@/features/achievements/api';
import { apiFetch } from '@/lib/api-client';

export interface ReviewQueueItem {
  id: string;
  eventName: string;
  organizerName: string;
  level: AchievementLevel;
  achievementDate: string;
  status: SubmissionStatus;
  isLate: boolean;
  submissionVersion: number;
  submittedAt: string | null;
  lastReviewedAt: string | null;
  hasDuplicateWarning: boolean;
  duplicateCertificateCount: number;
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
  certificates: SafeCertificateItem[];
  _count: { reviews: number; certificates: number };
}

export interface ReviewDetailData extends Omit<ReviewQueueItem, 'hasDuplicateWarning' | 'duplicateCertificateCount'> {
  positionOrAward: string | null;
  description: string | null;
  achievement: {
    id: string;
    title: string;
    organizerName: string;
    level: AchievementLevel;
    eventDate: string;
  } | null;
  reviews: SubmissionReviewItem[];
  statusHistory: SubmissionStatusHistoryItem[];
  duplicateSummary: {
    hasDuplicateWarning: boolean;
    flaggedCertificateCount: number;
    flaggedCertificateIds: string[];
  };
}

export interface ReviewQueueQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: SubmissionStatus;
  includeDecided?: boolean;
  categoryId?: string;
  semesterId?: string;
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  isLate?: boolean;
  hasDuplicateWarning?: boolean;
  sortBy?: 'submittedAt' | 'createdAt' | 'achievementDate' | 'lastReviewedAt';
  sortOrder?: 'asc' | 'desc';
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

function buildMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 10, total: count, totalPages: 1 };
}

export const reviewsApi = {
  async listQueue(params: ReviewQueueQueryParams = {}) {
    const res = await apiFetch<ReviewQueueItem[]>(
      `/reviews/queue${toQueryString(params as Record<string, string | number | boolean | undefined>)}`,
    );
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getDetail(submissionId: string): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(`/reviews/submissions/${submissionId}`);
    return res.data;
  },

  async startReview(submissionId: string): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(`/submissions/${submissionId}/start-review`, {
      method: 'POST',
    });
    return res.data;
  },

  async approve(submissionId: string, remarks?: string): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(`/submissions/${submissionId}/approve`, {
      method: 'POST',
      body: JSON.stringify(remarks?.trim() ? { remarks: remarks.trim() } : {}),
    });
    return res.data;
  },

  async reject(submissionId: string, remarks: string): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(`/submissions/${submissionId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ remarks: remarks.trim() }),
    });
    return res.data;
  },

  async requestCorrection(submissionId: string, remarks: string): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(
      `/submissions/${submissionId}/request-correction`,
      {
        method: 'POST',
        body: JSON.stringify({ remarks: remarks.trim() }),
      },
    );
    return res.data;
  },

  async override(
    submissionId: string,
    payload: {
      decision: SubmissionStatus.APPROVED | SubmissionStatus.REJECTED | SubmissionStatus.CHANGES_REQUESTED;
      overrideReason: string;
      remarks?: string;
    },
  ): Promise<ReviewDetailData> {
    const res = await apiFetch<ReviewDetailData>(`/submissions/${submissionId}/override`, {
      method: 'POST',
      body: JSON.stringify({
        decision: payload.decision,
        overrideReason: payload.overrideReason.trim(),
        ...(payload.remarks?.trim() ? { remarks: payload.remarks.trim() } : {}),
      }),
    });
    return res.data;
  },
};
