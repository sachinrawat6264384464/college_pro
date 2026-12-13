'use client';

import type { AchievementLevel } from '@cms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  achievementsApi,
  certificatesApi,
  type SubmissionQueryParams,
} from '@/features/achievements/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { toast } from '@/stores/toast-store';

export const ACHIEVEMENT_QUERY_KEYS = {
  categories: (params: Record<string, unknown>) => ['achievement-categories', params] as const,
  catalog: (params: Record<string, unknown>) => ['achievements-catalog', params] as const,
  mySubmissions: (params: Record<string, unknown>) => ['submissions', 'my', params] as const,
  allSubmissions: (params: Record<string, unknown>) => ['submissions', 'all', params] as const,
  detail: (id: string) => ['submissions', 'detail', id] as const,
  duplicates: (certId: string) => ['certificates', certId, 'duplicates'] as const,
};

export function useCategoriesQuery(
  params: { page?: number; limit?: number; search?: string; isActive?: boolean } = {},
) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.categories(params),
    queryFn: () => achievementsApi.listCategories(params),
  });
}

export function useCatalogQuery(
  params: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    level?: AchievementLevel;
  } = {},
) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.catalog(params),
    queryFn: () => achievementsApi.listCatalog(params),
  });
}

export function useMySubmissionsQuery(params: SubmissionQueryParams = {}) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.mySubmissions(params as Record<string, unknown>),
    queryFn: () => achievementsApi.listMySubmissions(params),
  });
}

export function useAllSubmissionsQuery(params: SubmissionQueryParams = {}) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.allSubmissions(params as Record<string, unknown>),
    queryFn: () => achievementsApi.listSubmissions(params),
  });
}

export function useSubmissionDetailQuery(id: string) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.detail(id),
    queryFn: () => achievementsApi.getSubmissionById(id),
    enabled: Boolean(id),
  });
}

export function useCertificateDuplicatesQuery(certificateId: string | null) {
  return useQuery({
    queryKey: ACHIEVEMENT_QUERY_KEYS.duplicates(certificateId ?? 'none'),
    queryFn: () => certificatesApi.getDuplicateMatches(certificateId as string),
    enabled: Boolean(certificateId),
  });
}

export function useAchievementMutations(submissionId?: string) {
  const qc = useQueryClient();

  const invalidateSubmissions = () => {
    void qc.invalidateQueries({ queryKey: ['submissions'] });
    void qc.invalidateQueries({ queryKey: ['reviews'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    if (submissionId) {
      void qc.invalidateQueries({ queryKey: ACHIEVEMENT_QUERY_KEYS.detail(submissionId) });
    }
  };

  return {
    createCategory: useMutation({
      mutationFn: achievementsApi.createCategory,
      onSuccess: () => {
        toast.success('Category created');
        void qc.invalidateQueries({ queryKey: ['achievement-categories'] });
      },
      onError: (err) => toast.error('Unable to create category', getFriendlyErrorMessage(err)),
    }),
    deleteCategory: useMutation({
      mutationFn: achievementsApi.deleteCategory,
      onSuccess: () => {
        toast.success('Category archived');
        void qc.invalidateQueries({ queryKey: ['achievement-categories'] });
      },
      onError: (err) => toast.error('Unable to archive category', getFriendlyErrorMessage(err)),
    }),
    createCatalog: useMutation({
      mutationFn: achievementsApi.createCatalog,
      onSuccess: () => {
        toast.success('Catalog event added');
        void qc.invalidateQueries({ queryKey: ['achievements-catalog'] });
      },
      onError: (err) => toast.error('Unable to create catalog event', getFriendlyErrorMessage(err)),
    }),
    createSubmission: useMutation({
      mutationFn: achievementsApi.createSubmission,
      onSuccess: (created) => {
        toast.success(
          created.status === 'DRAFT' ? 'Draft saved' : 'Achievement submitted',
        );
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to save achievement', getFriendlyErrorMessage(err)),
    }),
    updateSubmission: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof achievementsApi.updateSubmission>[1];
      }) => achievementsApi.updateSubmission(id, payload),
      onSuccess: () => {
        toast.success('Submission updated');
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to update submission', getFriendlyErrorMessage(err)),
    }),
    submitSubmission: useMutation({
      mutationFn: achievementsApi.submitSubmission,
      onSuccess: (updated) => {
        toast.success(
          updated.isLate
            ? 'Submitted (marked late within grace window)'
            : 'Submission sent for coordinator review',
        );
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to submit achievement', getFriendlyErrorMessage(err)),
    }),
    deleteSubmission: useMutation({
      mutationFn: achievementsApi.deleteSubmission,
      onSuccess: () => {
        toast.success('Draft deleted');
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to delete draft', getFriendlyErrorMessage(err)),
    }),
    uploadCertificate: useMutation({
      mutationFn: ({ subId, file }: { subId: string; file: File }) =>
        certificatesApi.uploadForSubmission(subId, file),
      onSuccess: (cert) => {
        if (cert.duplicateWarning) {
          toast.warning(
            'Certificate uploaded with duplicate SHA-256 notice',
            'Your file matched an existing institutional upload. Shared team certificates remain valid for coordinator verification.',
          );
        } else {
          toast.success('Certificate uploaded');
        }
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Certificate upload failed', getFriendlyErrorMessage(err)),
    }),
    replaceCertificate: useMutation({
      mutationFn: ({ certificateId, file }: { certificateId: string; file: File }) =>
        certificatesApi.replaceCertificate(certificateId, file),
      onSuccess: (cert) => {
        if (cert.duplicateWarning) {
          toast.warning('Certificate replaced (duplicate SHA-256 notice flagged for review)');
        } else {
          toast.success('Certificate replaced cleanly');
        }
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Certificate replacement failed', getFriendlyErrorMessage(err)),
    }),
    deleteCertificate: useMutation({
      mutationFn: certificatesApi.deleteDraftCertificate,
      onSuccess: () => {
        toast.success('Certificate removed');
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to remove certificate', getFriendlyErrorMessage(err)),
    }),
    archiveCertificate: useMutation({
      mutationFn: ({ certificateId, reason }: { certificateId: string; reason?: string }) =>
        certificatesApi.archiveCertificate(certificateId, reason),
      onSuccess: () => {
        toast.success('Certificate archived');
        invalidateSubmissions();
      },
      onError: (err) => toast.error('Unable to archive certificate', getFriendlyErrorMessage(err)),
    }),
  };
}
